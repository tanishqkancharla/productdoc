import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "maui";
import { Check, ChevronLeft, ChevronRight } from "maui/icons";
import { init } from "md4x/standalone";
import { loadMermaid } from "../mermaid.ts";
import {
  SESSION_STORE_REV,
  sessionStoreChanges,
  sessionStoreFiles,
} from "../host/sessionStorePr.ts";
import { HostFilesContext } from "../host/files.ts";
import { parseViewerDocument, type ViewerDocument } from "../parseViewer.ts";
import {
  ChangesLoaderContext,
  type ChangesLoader,
} from "../viewer/changesSource.ts";
import {
  PreviewsSourceContext,
  type PreviewsSource,
} from "../viewer/previews/config.ts";
import { ViewerApp } from "../viewer/ViewerApp.tsx";
import type { SpecNav } from "../viewer/specNav.tsx";
import { CommentCard } from "../viewer/CommentCard.tsx";
import { CommentsContext, type CommentStore } from "../viewer/comments.ts";
import { ShareForm } from "../viewer/share/ShareForm.tsx";

/*
 * The homepage's example document, drawn by the real Productdoc viewer.
 */

let parser: Promise<void> | undefined;
const parsed = new Map<string, Promise<ViewerDocument | Error>>();

/** A document parsed the way every viewer parses one, once per page. */
function useDocument(source: string, file: string) {
  const [document, setDocument] = useState<ViewerDocument | Error>();
  useEffect(() => {
    let active = true;
    // The example documents draw Mermaid diagrams, which load on demand.
    parser ??= Promise.all([init(), loadMermaid()]).then(() => undefined);
    let request = parsed.get(file);
    if (request === undefined) {
      request = parser.then(() => parseViewerDocument(source, file));
      parsed.set(file, request);
    }
    // oxlint-disable-next-line typescript/no-floating-promises -- The effect owns this parse.
    void request.then((result) => {
      if (active) setDocument(result);
    });
    return () => {
      active = false;
    };
  }, [source, file]);
  if (document instanceof Error) throw document;
  return document;
}

/** The example pull request's commit and files, so a diagram box opens real code. */
const loadChanges: ChangesLoader = async (rev) =>
  rev === SESSION_STORE_REV
    ? sessionStoreChanges
    : new Error(`The homepage only has the changes in ${SESSION_STORE_REV}.`);

/** The homepage's own preview page, with the example app's stories. */
const previews: PreviewsSource = {
  load: async () => ({ config: { flows: { transitions: "play" } } }),
  page: "/previews.html",
};

/** The real Productdoc viewer, hosted the way productdoc.dev hosts shared documents. */
function Viewer(props: {
  document: ViewerDocument;
  spec?: SpecNav;
  title?: string;
}) {
  // The viewer names the tab after its document; this page keeps its own.
  // A parent's effect runs after its children's, so this wins.
  const [pageTitle] = useState(() => window.document.title);
  useEffect(() => {
    window.document.title = pageTitle;
  });
  return (
    <HostFilesContext.Provider value={sessionStoreFiles}>
      <ChangesLoaderContext.Provider value={loadChanges}>
        <PreviewsSourceContext.Provider value={previews}>
          <div className="pane-viewer">
            <ViewerApp
              document={props.document}
              mode="host"
              spec={props.spec}
              title={props.title}
            />
          </div>
        </PreviewsSourceContext.Provider>
      </ChangesLoaderContext.Provider>
    </HostFilesContext.Provider>
  );
}

/**
 * The example document: a plan for adding Sign in with Google to Notely, with
 * one of each block the homepage tours (sections.tsx). Its headings name the
 * tour's stops.
 */
const planDoc = `# Sign in with Google for Notely

People can sign in to Notely with their Google account. The first time, Notely makes them an account; if they already signed up with that email, Google is added to the account they have.

## How sign-in works

\`\`\`mermaid diff [What changes on the sign-in page]
 flowchart LR
   Page[Sign-in page] --> Password[Email and password]
+  Page --> Google[Continue with Google]
+  Google -->|new email| Create[Make an account]
+  Google -->|known email| Link[Add Google to it]
\`\`\`

## A sign-in, step by step

\`\`\`services
service Browser "sign-in page"
  state session = none
service Notely "Notely server"
  state account = ada@notely.app
service Google "Google accounts"

start "Ada signs in with Google"
  > Ada already has a Notely account, so Google is added to it.

step "Ada picks Continue with Google"
  > The page sends her to Notely, which sends her on to Google.
  Browser -> Notely: GET /auth/google
  Notely -> Google: redirect with Notely's client ID
step "Google checks it's Ada"
  > She approves, and Google sends her back with a one-time code.
  Google -> Notely: callback with code
step "Notely signs her in"
  > Notely trades the code for her email, finds her account, and starts a session.
  Notely -> Browser: session cookie
  Browser.session = Ada
\`\`\`

## Where sign-in runs

\`\`\`callstack [Handle the callback]
 session = signIn(request)
 ├── user = findUserByEmail(email)
+├── if google: user = linkGoogle(user, profile) # a new email makes the account
 └── return startSession(user)
\`\`\`

## The sign-in page

\`\`\`flow [Signing in with Google]
notely-sign-in--default
  notely-sign-in--choose-account: Continue with Google
    notely-sign-in--link-existing: Pick ada@notely.app
      notely-sign-in--welcome-back: Link Google to this account
    notely-sign-in--new-account: Pick ada@gmail.com
\`\`\`

## Open questions

- Should people who signed up with Google be able to set a password later?
- Do we need Sign in with Apple too, for the iPhone app?
`;

/** The example plan, in the real viewer, beside the second statement and in the tour. */
export function DocMock() {
  const document = useDocument(planDoc, "google-sign-in-plan.md");
  return document && <Viewer document={document} />;
}

/* ---------- The feature cards' pictures (sections.tsx) ---------- */

const pages = [
  { file: "00-cover.md", slug: "", title: "Sign in with Google for Notely" },
  {
    file: "01-sign-in-page.md",
    slug: "sign-in-page",
    title: "The sign-in page",
  },
  { file: "02-new-accounts.md", slug: "new-accounts", title: "New accounts" },
  { file: "03-linking.md", slug: "linking", title: "Linking accounts" },
];
const pagesSpec: SpecNav = {
  title: "Sign in with Google for Notely",
  pages,
  current: pages[1]!,
  href: (page) => `#${page.slug}`,
  navigate: () => {},
};
const pageDoc = `# The sign-in page

| Button | What it does |
| --- | --- |
| Continue with Google | Sends people to Google, then back to Notely. |
| Sign in | Works as before, with an email and password. |

A Continue with Google button sits above the email and password fields.
`;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs `steps` each time `play` counts up. At 0, and for readers who'd rather
 * not see motion, the picture stays finished.
 */
function useReplay(play: number, steps: () => [number, () => void][]) {
  useEffect(() => {
    if (play === 0 || still()) return;
    const timers = steps().map(([at, run]) => setTimeout(run, at));
    return () => timers.forEach(clearTimeout);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- Only a new play restarts the steps.
  }, [play]);
}

/** Restarts the CSS animations under an element marked `data-play`. */
function useRestart(play: number) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || play === 0 || still()) return;
    element.removeAttribute("data-play");
    void element.offsetWidth;
    element.setAttribute("data-play", "");
  }, [play]);
  return ref;
}

/** Types into a field the way a person would, so React sees every change. */
function typeInto(
  field: HTMLInputElement | HTMLTextAreaElement | null | undefined,
  value: string,
) {
  if (!field) return;
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value",
  )?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** One step per letter of `value`, starting at `from` ms. */
function typing(
  from: number,
  value: string,
  field: () => HTMLInputElement | HTMLTextAreaElement | null | undefined,
  every = 38,
): [number, () => void][] {
  return [...value].map((_, index) => [
    from + index * every,
    () => typeInto(field(), value.slice(0, index + 1)),
  ]);
}

/** One page of a four-page plan, with the viewer's page menu open on it. */
export function PagesMock(props: { play: number }) {
  const document = useDocument(pageDoc, "sign-in-page.md");
  const ref = useRestart(props.play);
  return (
    <div ref={ref} className="pages-replay">
      {document && <Viewer document={document} spec={pagesSpec} />}
    </div>
  );
}

const diagramSlides = [
  {
    kind: "Sequence",
    title: "Sequence diagram",
    source: `## Ada signs in with Google

\`\`\`mermaid
sequenceDiagram
  Browser->>Notely: Continue with Google
  Notely->>Google: Ask who this is
  Google-->>Notely: It's Ada
  Notely-->>Browser: Signed in
\`\`\`
`,
  },
  {
    kind: "Mermaid diff",
    title: "Mermaid diff diagram",
    source: `## How sign-in works

\`\`\`mermaid diff
 flowchart LR
   Page[Sign-in page] --> Password[Email and password]
+  Page --> Google[Continue with Google]
+  Google -->|new email| Create[Make an account]
\`\`\`
`,
  },
  {
    kind: "State machine",
    title: "State machine",
    source: `## A sign-in's life

\`\`\`mermaid
stateDiagram-v2
  direction LR
  [*] --> SignedOut
  SignedOut --> AtGoogle: Continue with Google
  AtGoogle --> SignedIn: approved
  AtGoogle --> SignedOut: cancelled
\`\`\`
`,
  },
  {
    kind: "Interactive services",
    title: "Interactive service diagram",
    source: `## A sign-in

\`\`\`services
service Browser "sign-in page"
  state session = none
service Notely "Notely server"
service Google "Google accounts"

start "Ada signs in with Google"

step "Ada picks Continue with Google"
  Browser -> Notely: GET /auth/google
  Notely -> Google: redirect
step "Notely signs her in"
  Google -> Notely: callback with code
  Notely -> Browser: session cookie
  Browser.session = Ada
\`\`\`
`,
  },
  {
    kind: "Call stack",
    title: "Call stack",
    source: `## Where sign-in runs

\`\`\`callstack
 session = signIn(request)
 ├── user = findUserByEmail(email)
+├── if google: user = linkGoogle(user, profile)
 └── return startSession(user)
\`\`\`
`,
  },
];

function DiagramSlide(props: { index: number }) {
  const slide = diagramSlides[props.index]!;
  const document = useDocument(
    slide.source,
    `diagram-${String(props.index)}.md`,
  );
  return (
    document && (
      <Viewer document={document} title="Sign in with Google for Notely" />
    )
  );
}

/** The kinds of diagram a document draws, one every fifteen seconds. */
export function DiagramsMock() {
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState(() => new Set([0, 1]));
  const [turn, setTurn] = useState(0);
  const go = (next: number) => {
    const wrapped = (next + diagramSlides.length) % diagramSlides.length;
    setIndex(wrapped);
    setSeen((current) =>
      new Set(current).add(wrapped).add((wrapped + 1) % diagramSlides.length),
    );
  };
  // Moving by hand starts the next fifteen seconds over.
  useEffect(() => {
    if (still()) return;
    const timer = setTimeout(() => go(index + 1), 15_000);
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- go only reads index.
  }, [index, turn]);
  return (
    <div className="carousel">
      <div className="carousel-window" inert>
        <div
          className="carousel-track"
          style={{ transform: `translateX(${String(-index * 100)}%)` }}
        >
          {diagramSlides.map((entry, slideIndex) => (
            <div
              key={entry.kind}
              className="carousel-slide"
              data-kind={entry.kind}
            >
              {seen.has(slideIndex) && <DiagramSlide index={slideIndex} />}
            </div>
          ))}
        </div>
      </div>
      <p className="carousel-caption" aria-live="polite">
        {diagramSlides[index]?.title}
      </p>
      <div className="carousel-arrow carousel-prev">
        <Button
          variant="quiet"
          size="sm"
          aria-label="Previous diagram"
          onPress={() => {
            go(index - 1);
            setTurn((count) => count + 1);
          }}
        >
          <ChevronLeft size="sm" />
        </Button>
      </div>
      <div className="carousel-arrow carousel-next">
        <Button
          variant="quiet"
          size="sm"
          aria-label="Next diagram"
          onPress={() => {
            go(index + 1);
            setTurn((count) => count + 1);
          }}
        >
          <ChevronRight size="sm" />
        </Button>
      </div>
    </div>
  );
}

const comment = {
  id: "example",
  body: "Ask new people for a username first, or everyone ends up named after their email.",
  anchor: {
    kind: "text" as const,
    quote: "The first time, Notely makes them an account.",
    prefix: "",
    suffix: "",
    offset: 0,
    display: "The first time, Notely makes them an account.",
    section: "New accounts",
  },
};

type CommentPhase = "plain" | "marked" | "writing" | "saved";

/**
 * A reader's comment, as the viewer shows it beside the page. Played, the
 * reader marks the line, opens a comment, types it, and saves it.
 */
export function CommentMock(props: { play: number }) {
  const [phase, setPhase] = useState<CommentPhase>("saved");
  const root = useRef<HTMLDivElement>(null);
  useReplay(props.play, () => [
    [0, () => setPhase("plain")],
    [450, () => setPhase("marked")],
    [1100, () => setPhase("writing")],
    ...typing(
      1500,
      comment.body,
      () => root.current?.querySelector("textarea"),
      16,
    ),
    [
      1700 + comment.body.length * 16,
      () =>
        [...(root.current?.querySelectorAll("button") ?? [])]
          .find((button) => button.textContent === "Comment")
          ?.click(),
    ],
    [2000 + comment.body.length * 16, () => setPhase("saved")],
  ]);
  const store: CommentStore = {
    comments: phase === "saved" ? [comment] : [],
    draft: phase === "writing" ? comment.anchor : undefined,
    activeId: comment.id,
    startDraft: () => {},
    cancelDraft: () => {},
    saveDraft: () => setPhase("saved"),
    update: () => {},
    remove: () => {},
    setActiveId: () => {},
  };
  return (
    <CommentsContext.Provider value={store}>
      <div ref={root} className="comment-replay" inert>
        <p className="feature-quote" data-marked={phase !== "plain"}>
          People can sign in with their Google account.{" "}
          {/* One word after another, so the highlight sweeps line by line. */}
          <mark>
            {comment.anchor.quote.split(" ").map((word, index, words) => (
              <span
                key={index}
                className="sweep"
                style={{ transitionDelay: `${String(index * 55)}ms` }}
              >
                {index < words.length - 1 ? `${word} ` : word}
              </span>
            ))}
          </mark>
        </p>
        {phase === "writing" && <CommentCard comment={undefined} />}
        {phase === "saved" && <CommentCard comment={comment} />}
      </div>
    </CommentsContext.Provider>
  );
}

const owner = { name: "Tanishq Kancharla", email: "tanishq@notely.app" };
const shareLink = "https://productdoc.dev/d/k3v9q2xa7m";

/**
 * The camera's two shots of the share dialog, both pinned at the top left of
 * its content: "wide" shows all of it, "compose" pushes in on adding a
 * person. Each is sized for the tallest the dialog gets while it's on screen,
 * so the dialog grows inside the frame and the camera never chases it.
 */
type Shot = "wide" | "compose";
const shotHeight: Record<Shot, number> = { wide: 379, compose: 283 };

/** The element's box in the camera's own coordinates, before any zoom. */
function boxIn(element: Element, frame: HTMLElement) {
  const target = element as HTMLElement;
  let node = target;
  let left = 0;
  let top = 0;
  while (node !== frame && node.offsetParent instanceof HTMLElement) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent;
  }
  return {
    left,
    top,
    right: left + target.offsetWidth,
    bottom: top + target.offsetHeight,
  };
}

type RingMode = "look" | "focus" | "new" | "press" | "pending" | "done";

/**
 * The share dialog. The card is shorter than the dialog, so a camera frames
 * it. Played, it adds a person and shares, while a ring shows where to look.
 */
export function ShareMock(props: { play: number }) {
  const [shot, setShot] = useState<Shot>("wide");
  const camera = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [view, setView] = useState("");
  // The first framing lands at once; later shots glide.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (view === "" || ready) return;
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [view, ready]);

  const inDialog = (selector: string) =>
    camera.current?.querySelector(`:scope > section ${selector}`);
  const shareButton = () =>
    camera.current?.querySelector<HTMLButtonElement>(
      ":scope > section > div:last-child > button:last-child",
    );

  /** Moves the ring onto an element, or onto just its words with `words`. */
  const aim = (
    target: Element | null | undefined,
    mode: RingMode,
    options: { pad?: number; radius?: number; words?: boolean } = {},
  ) => {
    const frame = camera.current;
    const node = ring.current;
    if (!target || !frame || !node) return;
    const { pad = 4, radius = 8, words = false } = options;
    const box = boxIn(target, frame);
    let width = box.right - box.left;
    if (words) {
      // Measured on screen, then undone by the same ratio, so the zoom cancels.
      const range = document.createRange();
      range.selectNodeContents(target);
      const shown = target.getBoundingClientRect().width;
      width = (range.getBoundingClientRect().width / (shown || 1)) * width;
    }
    node.style.translate = `${String(box.left - pad)}px ${String(box.top - pad)}px`;
    node.style.width = `${String(width + pad * 2)}px`;
    node.style.height = `${String(box.bottom - box.top + pad * 2)}px`;
    node.style.setProperty("--r", `${String(radius)}px`);
    // Setting a mode again replays its animation.
    node.removeAttribute("data-mode");
    void node.offsetWidth;
    node.dataset.mode = mode;
    node.setAttribute("data-on", "");
  };

  useReplay(props.play, () => {
    const field = () =>
      inDialog("form input") as HTMLInputElement | null | undefined;
    const press = (on: boolean) =>
      camera.current?.toggleAttribute("data-press", on);
    // Once it's shared, Copy link wakes up, and the ring lands on it.
    const settle = () => {
      const node = ring.current;
      if (!node || node.dataset.mode === "done") return;
      const copy = camera.current?.querySelector<HTMLButtonElement>(
        ":scope > section > div:last-child > button:first-child",
      );
      if (!copy || copy.disabled) return;
      node.setAttribute("data-snap", "");
      aim(copy, "done", { pad: 3 });
      void node.offsetWidth;
      node.removeAttribute("data-snap");
    };
    return [
      [
        0,
        () => {
          setShot("wide");
          const node = ring.current;
          if (!node) return;
          node.setAttribute("data-snap", "");
          node.removeAttribute("data-on");
          node.removeAttribute("data-mode");
          void node.offsetWidth;
          node.removeAttribute("data-snap");
        },
      ],
      [300, () => setShot("compose")],
      [1200, () => aim(field(), "focus", { pad: 3, radius: 7 })],
      ...typing(1400, "ada@notely.app", field, 55),
      [
        2400,
        () =>
          (
            inDialog("form") as HTMLFormElement | null | undefined
          )?.requestSubmit(),
      ],
      [2550, () => aim(inDialog("ul > li:last-child"), "new", { radius: 10 })],
      [3300, () => setShot("wide")],
      [3500, () => aim(shareButton(), "focus", { pad: 3 })],
      [
        4250,
        () => {
          press(true);
          aim(shareButton(), "press", { pad: 3 });
        },
      ],
      [
        4400,
        () => {
          press(false);
          shareButton()?.click();
          aim(shareButton(), "pending", { pad: 3 });
        },
      ],
      // While it shares, the button moves and changes shape, so the ring
      // steps away instead of chasing it.
      [4800, () => ring.current?.removeAttribute("data-on")],
      ...[5300, 5600, 5900, 6200, 6500].map((at): [number, () => void] => [
        at,
        () => settle(),
      ]),
      [8000, () => ring.current?.removeAttribute("data-on")],
    ];
  });

  // A resized card, or a dialog that changes size, frames the shot again.
  const [size, setSize] = useState(0);
  useEffect(() => {
    const frame = camera.current;
    const stage = frame?.parentElement;
    if (!frame || !stage) return;
    const observer = new ResizeObserver(() => setSize((count) => count + 1));
    observer.observe(stage);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // Frame the shot from the content's top left: fit its width when it can,
  // and its height above the card's blurred bottom tenth.
  useLayoutEffect(() => {
    const frame = camera.current;
    const stage = frame?.parentElement;
    const column = frame?.querySelector('button[aria-label^="Access"]');
    const title = frame?.querySelector("h2");
    if (!frame || !stage || !column || !title) return;
    const margin = 12;
    const width = stage.clientWidth;
    const clear = stage.clientHeight * 0.9;
    const content = boxIn(column, frame);
    const top = boxIn(title, frame).top;
    const columnWidth = content.right - content.left;
    const scale = Math.min(
      1,
      shot === "wide" ? (width - margin * 2) / columnWidth : Infinity,
      (clear - margin) / shotHeight[shot],
    );
    const x =
      columnWidth * scale <= width - margin * 2
        ? (width - columnWidth * scale) / 2 - content.left * scale
        : margin - content.left * scale;
    const y = margin - top * scale;
    setView(
      `translate(${String(x)}px, ${String(y)}px) scale(${String(scale)})`,
    );
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A resize or a fresh dialog changes the layout it measures.
  }, [shot, size, props.play]);

  const fresh = props.play > 0 && !still();
  return (
    <div
      ref={camera}
      className="share-camera"
      style={{ transform: view, transition: ready ? undefined : "none" }}
      inert
    >
      <ShareForm
        key={props.play}
        title="Sign in with Google for Notely"
        account={owner}
        owner={owner}
        shared={
          fresh
            ? undefined
            : {
                link: shareLink,
                access: "restricted",
                people: ["ada@notely.app"],
                updated: "just now",
                unpublished: 0,
              }
        }
        contents="4 pages"
        sourceFiles={[]}
        cover={<div />}
        features={{ restricted: true }}
        api={{
          startSignIn: async () => ({ code: "", url: "" }),
          signedIn: () => new Promise(() => {}),
          share: () =>
            new Promise((resolve) =>
              setTimeout(() => resolve({ link: shareLink }), 900),
            ),
        }}
        onClose={() => {}}
      />
      <div ref={ring} className="share-ring" aria-hidden="true">
        <span className="share-ring-check">
          <Check size="xs" />
        </span>
      </div>
    </div>
  );
}
