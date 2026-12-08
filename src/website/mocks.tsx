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
  load: async () => ({ config: {} }),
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
 * The example document: a plan for group bookings at Tably, with one of each
 * block the homepage tours (sections.tsx). Its headings name the tour's stops.
 */
const planDoc = `# Group bookings for Tably

Diners can book one table for up to twelve people. The host sees the whole party as one booking, and each guest gets their own reminder.

## How a group books

\`\`\`mermaid diff [What changes in the booking flow]
 flowchart LR
   Page[Booking page] --> Size[Party size]
+  Size -->|over 6| Phone[Ask for a phone number]
   Size --> Host[Host view]
\`\`\`

## A booking for eight, step by step

\`\`\`services diff
 service Guest "booking page"
   state party = none
 service API "bookings API"
 service Restaurant "host view"
   state held = no table

 start "Ada books for eight"
   > Parties over six now leave a phone number, so the restaurant can call ahead.

 step "Ada picks eight people"
   Guest -> API: POST /bookings party=8
   Guest.party = 8
+step "The API asks for a phone number"
+  API -> Guest: phone required
 step "The restaurant holds a table"
   API -> Restaurant: hold table 12
   Restaurant.held = table 12
\`\`\`

## Where the check runs

\`\`\`callstack [Save a booking]
 booking = createBooking(request)
 ├── party = parsePartySize(request)
+├── if party > 6: requirePhone(request) # call ahead
 └── return saveBooking(party)
\`\`\`

## The code that changes

\`\`\`diff [booking/limits.ts]
 export const limits = {
-  maxGuests: 6,
+  maxGuests: 12,
+  callAheadOver: 6,
 };
\`\`\`

## The booking form

\`\`\`preview [Booking form]
tably-booking-form--default
\`\`\`

## Open questions

- Should large parties pay a deposit? The restaurant decides, so the setting starts off.
- Can the host split the bill per guest?
`;

/** The example plan, in the real viewer, beside the second statement and in the tour. */
export function DocMock() {
  const document = useDocument(planDoc, "group-bookings-plan.md");
  return document && <Viewer document={document} />;
}

/* ---------- The feature cards' pictures (sections.tsx) ---------- */

const pages = [
  { file: "00-cover.md", slug: "", title: "Group bookings for Tably" },
  { file: "01-party-size.md", slug: "party-size", title: "Party size" },
  { file: "02-phone-number.md", slug: "phone-number", title: "A phone number" },
  { file: "03-host-view.md", slug: "host-view", title: "The host view" },
];
const pagesSpec: SpecNav = {
  title: "Group bookings for Tably",
  pages,
  current: pages[1]!,
  href: (page) => `#${page.slug}`,
  navigate: () => {},
};
const pageDoc = `# Party size

The party size field now goes up to twelve. Over six, the form asks for a phone number.

## Limits

### Up to twelve guests

The field stops at twelve.

### A phone number over six

The restaurant calls ahead for big parties.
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
  const document = useDocument(pageDoc, "party-size.md");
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
    source: `## Ada books for eight

\`\`\`mermaid
sequenceDiagram
  Guest->>API: Book 8 at 7pm
  API->>Restaurant: Hold a table
  Restaurant-->>API: Held, call ahead
  API-->>Guest: Booked
\`\`\`
`,
  },
  {
    kind: "Flowchart",
    title: "Flowchart",
    source: `## How a group books

\`\`\`mermaid diff
 flowchart LR
   Page[Booking page] --> Size[Party size]
+  Size -->|over 6| Phone[Ask for a phone number]
   Size --> Host[Host view]
\`\`\`
`,
  },
  {
    kind: "State machine",
    title: "State machine",
    source: `## A booking's life

\`\`\`mermaid
stateDiagram-v2
  direction LR
  [*] --> Requested
  Requested --> Held
  Held --> Confirmed: phone checked
  Held --> Released: no answer
\`\`\`
`,
  },
  {
    kind: "Services",
    title: "Services",
    source: `## A booking for eight

\`\`\`services
service Guest "booking page"
  state party = none
service API "bookings API"
service Restaurant "host view"
  state held = no table

start "Ada books for eight"

step "Ada picks eight people"
  Guest -> API: POST /bookings party=8
  Guest.party = 8
step "The restaurant holds a table"
  API -> Restaurant: hold table 12
  Restaurant.held = table 12
\`\`\`
`,
  },
  {
    kind: "Call stack",
    title: "Call stack",
    source: `## Where the check runs

\`\`\`callstack
 booking = createBooking(request)
 ├── party = parsePartySize(request)
+├── if party > 6: requirePhone(request) # call ahead
 └── return saveBooking(party)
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
    document && <Viewer document={document} title="Group bookings for Tably" />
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
  body: "Skip this for signed-in guests. We already have their number.",
  anchor: {
    kind: "text" as const,
    quote: "Over six, the form asks for a phone number.",
    prefix: "",
    suffix: "",
    offset: 0,
    display: "Over six, the form asks for a phone number.",
    section: "Party size",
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
          The party size field goes up to twelve.{" "}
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

const owner = { name: "Tanishq Kancharla", email: "tanishq@tably.com" };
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
      ...typing(1400, "ada@tably.com", field, 55),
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
        title="Group bookings for Tably"
        account={owner}
        owner={owner}
        shared={
          fresh
            ? undefined
            : {
                link: shareLink,
                access: "restricted",
                people: ["ada@tably.com"],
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
