import { Fragment, type CSSProperties } from "react";

/**
 * The homepage below the hero: a scroll story in which one statement turns
 * into the next, then feature cards. home.css runs the reveals on the browser's own
 * scroll timeline; where that is unsupported, everything shows in full.
 */

/** A painted object that turns and repaints a stroke or two as you scroll past; home.css draws each. */
type Relic = "mona" | "sconce" | "glasses" | "hourglass" | "key" | "agents";

function Relics(props: { relics: Relic[] | undefined }) {
  return props.relics?.map((relic) => (
    <i key={relic} className={`relic relic-${relic}`} aria-hidden />
  ));
}

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

/**
 * One sentence, split into words. Each word writes in over its own slice of
 * [from, to] of the scene's pinned scroll. `*words*` are emphasized.
 */
function Sentence(props: { text: string; from: number; to: number }) {
  const raw = props.text.split(" ");
  const first = raw.findIndex((word) => word.startsWith("*"));
  const last = raw.findIndex((word) => word.endsWith("*"));
  const step = (props.to - props.from) / raw.length;
  return (
    <h2>
      {raw.map((word, i) => (
        <Fragment key={i}>
          <span
            className={
              first >= 0 && i >= first && i <= last ? "word em" : "word"
            }
            style={
              {
                "--a": pct(props.from + i * step),
                // Each word overlaps the next, so the sentence flows in.
                "--b": pct(Math.min(props.to, props.from + (i + 2.5) * step)),
              } as CSSProperties
            }
          >
            {word.replaceAll("*", "")}
          </span>{" "}
        </Fragment>
      ))}
    </h2>
  );
}

/**
 * The scroll story under the hero, pinned while you scroll through it. The
 * first sentence writes itself in, then night paint pops over it, and as
 * the paint pops away again the second sentence forms out of it. Then a prompt is
 * written in by hand and turns into the document it asks for, which reads
 * down.
 */
function Story() {
  return (
    <section
      className="story"
      aria-label="Why productdoc"
      style={{ "--stops": stops.length } as CSSProperties}
    >
      {/* Each clock spans one stretch of the pinned scroll, for home.css's timelines. */}
      <div className="story-clock" aria-hidden />
      <div className="tour-clock" aria-hidden />
      {/* Beats the page snaps to: each sentence and the prompt written, then each tour stop. */}
      {[0.22, 0.52, 0.675].map((at) => (
        <i key={at} className="beat" style={{ "--at": at } as CSSProperties} />
      ))}
      {stops.map((stop, i) => (
        <i
          key={stop.heading}
          className="beat tour-beat"
          style={{ "--at": (i + 0.36) / stops.length } as CSSProperties}
        />
      ))}
      <Relics relics={["mona", "glasses", "sconce", "hourglass", "key"]} />
      <div className="story-stage">
        <div className="scene scene-why">
          <Sentence
            text="More software than ever is getting built, but less code is being read or written"
            from={0}
            to={0.2}
          />
        </div>
        <div className="scene scene-what">
          <Sentence
            text="Productdoc is a skill for agents to write documents explaining software *at the product level*"
            from={0.34}
            to={0.5}
          />
          <TourNotes />
          <ExampleDocument />
        </div>
        <div className="tour-ring" aria-hidden />
        <svg className="tour-scribble" viewBox="0 0 130 60" aria-hidden>
          <text x="22" y="18" />
          {/* An arrow from the words back toward the form. */}
          <path
            pathLength={1}
            d="M40 26 C34 40 22 46 6 44 M6 44 l8 -6 M6 44 l9 4"
          />
        </svg>
      </div>
    </section>
  );
}

/**
 * The prompt someone gives their agent, written in letter by letter as you
 * scroll over [from, to] of the scene's pinned scroll.
 */
function Ask(props: { text: string; from: number; to: number }) {
  const step = (props.to - props.from) / props.text.replaceAll(" ", "").length;
  let n = 0;
  return (
    <p className="ask" aria-label={props.text}>
      {props.text.split(" ").map((word, w) => (
        <Fragment key={w}>
          <span className="ask-word" aria-hidden>
            {[...word].map((char) => {
              const i = n++;
              return (
                <span
                  key={i}
                  className="ink"
                  style={
                    {
                      "--a": pct(props.from + i * step),
                      "--b": pct(props.from + (i + 4) * step),
                    } as CSSProperties
                  }
                >
                  {char}
                </span>
              );
            })}
          </span>{" "}
        </Fragment>
      ))}
    </p>
  );
}

/** The prompt, then the document the agent makes from it. */
function ExampleDocument() {
  return (
    <div className="peek">
      <Ask
        text="“Create a productdoc for adding Sign in with Google”"
        from={0.53}
        to={0.66}
      />
      <div className="peek-window" aria-hidden>
        <div className="peek-doc" data-mock="doc" />
      </div>
    </div>
  );
}

/**
 * The tour, after the document opens: it moves to one block at a time, the
 * rest of it dims, and a note writes itself in where the sentence was, with
 * the part of the block it means ringed, and the words that name it
 * highlighted (`target`, found by its text; a
 * `row` target rings its whole line). Each stop names a heading in the
 * document (mocks.tsx); home.ts runs it.
 */
export const stops: {
  heading: string;
  note: string;
  mark: string;
  target?: string;
  row?: boolean;
  /** A handwritten aside beside the block's live preview. */
  scribble?: string;
}[] = [
  {
    heading: "How sign-in works",
    note: "Diagrams show what changes in the flow. Click any box to open its code.",
    mark: "what changes",
    target: "Continue with Google",
  },
  {
    heading: "A sign-in, step by step",
    note: "Step through a request one hop at a time, and see what each service keeps.",
    mark: "Step through a request",
  },
  {
    heading: "Where sign-in runs",
    note: "Call stacks show where new logic runs, marked against today's code.",
    mark: "where new logic runs",
    target: "linkGoogle",
    row: true,
  },
  {
    heading: "The code that changes",
    note: "Then the change itself, line by line.",
    mark: "the change itself",
    target: "GOOGLE_CLIENT_ID",
    row: true,
  },
  {
    heading: "The sign-in page",
    note: "And your real components, live and in every state.",
    scribble: "I’m interactive",
    mark: "your real components",
  },
];

function TourNotes() {
  const share = 1 / stops.length;
  return (
    <div className="tour-notes">
      {stops.map((stop, i) => (
        <div key={stop.heading} className="tour-note">
          <Sentence
            text={stop.note}
            from={(i + 0.04) * share}
            to={(i + 0.3) * share}
          />
        </div>
      ))}
    </div>
  );
}

/** What else productdoc does, after the tour: three cards, then two. */
const features: {
  title: string;
  body: string;
  /** A real piece of the viewer, drawn by demo.tsx; otherwise a painted object. */
  mock?: string;
  relic?: Relic;
  /** A short label beside the title, such as a release stage. */
  badge?: string;
  /** Its words on the left and its picture on the right. */
  side?: boolean;
}[] = [
  {
    title: "Many pages, one document",
    body: "Big changes split into pages you read in order, with a list to jump between them.",
    mock: "pages",
  },
  {
    title: "8 diagrams for your agent to use",
    body: "Flowcharts, sequences, state machines, services, call stacks, code diffs, and live UI previews and flows. Your agent picks the one that explains the change.",
    mock: "diagrams",
  },
  {
    title: "Comments go back to your agent",
    body: "Highlight any line, leave a note, and copy every comment to your agent at once.",
    mock: "comment",
  },
  {
    title: "Share a link",
    body: "Put a document on a link that anyone who has it can read, and update it as the document changes. Sharing is an invite-only beta.",
    mock: "share",
    badge: "Beta",
    side: true,
  },
  {
    title: "Works with any agent",
    body: "Amp, Claude Code, Codex, Cursor, Gemini, Copilot, Devin, OpenCode, Windsurf and more. Open source and MIT licensed.",
    relic: "agents",
  },
];

// Smooth Blur's in-out curve (smooth-blur.vercel.app) at 6px.
const blurSteps = [6, 5.96, 5.78, 5.3, 4.2, 1.8, 0.7, 0.2, 0.04];

/**
 * Blurs the bottom of a picture more the lower it goes: stacked layers, each
 * blurring an overlapping band a step further down a little more.
 */
function SmoothBlur() {
  return (
    <div className="smooth-blur" aria-hidden="true">
      {blurSteps.map((blur, step) => {
        const at = (offset: number) =>
          `${String(Math.min(100, Math.max(0, (step + offset) * 10)))}%`;
        return (
          <div
            key={blur}
            style={
              {
                "--blur": `${String(blur)}px`,
                "--mask": `linear-gradient(to top, transparent ${at(-2)}, #000 ${at(0)}, #000 ${at(1)}, transparent ${at(3)})`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

function More() {
  return (
    <section className="more" aria-labelledby="more-title">
      <h2 id="more-title">…and there’s more</h2>
      <div className="more-grid">
        {features.map((feature) => (
          <article
            key={feature.title}
            className={feature.side ? "feature side" : "feature"}
          >
            <div className="feature-visual">
              {feature.mock && (
                <div
                  className={`feature-mock feature-${feature.mock}`}
                  data-mock={feature.mock}
                />
              )}
              {feature.relic && <Relics relics={[feature.relic]} />}
              <SmoothBlur />
            </div>
            <div className="feature-text">
              <h3>
                {feature.title}
                {feature.badge && (
                  <span className="feature-badge">{feature.badge}</span>
                )}
              </h3>
              <p>{feature.body}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** Plain answers from the docs. */
const faqs: { q: string; a: React.ReactNode }[] = [
  {
    q: "What is productdoc?",
    a: "A skill for your coding agent. It writes visual documents about your code, such as explanations, plans, and reviews, and opens them in your browser.",
  },
  {
    q: "Which agents does it work with?",
    a: "Any coding agent that can load skills and run shell commands, such as Claude Code, Codex, Cursor, and Amp. Nothing in productdoc is specific to one agent.",
  },
  {
    q: "What do I need to install?",
    a: (
      <>
        Node.js 22 or newer, Git, and npm. Then add the skill with{" "}
        <code>
          npx skills add tanishqkancharla/productdoc --skill
          generate-product-doc
        </code>
        . Your agent installs the CLI from npm the first time it needs it.
      </>
    ),
  },
  {
    q: "Where do documents live?",
    a: (
      <>
        In your repository, as Markdown pages under{" "}
        <code>.productdoc/specs/</code> (existing <code>.diffmap/specs/</code>{" "}
        documents also keep working). You can read, edit, and commit them like
        any other file.
      </>
    ),
  },
  {
    q: "Where do my comments go?",
    a: "They stay in your browser. Choose Copy comments and paste them to your agent, and it revises the document.",
  },
  {
    q: "Is it free?",
    a: "Yes. Productdoc is open source under the MIT license.",
  },
  {
    q: "I used Diffmap. What changes?",
    a: (
      <>
        Productdoc is the same tool under a new name. Your documents keep
        working. <a href="/docs/migration">See how to switch</a>.
      </>
    ),
  },
];

function Faq() {
  return (
    <section className="faq" aria-labelledby="faq-title">
      <h2 id="faq-title">Questions</h2>
      <div className="faq-panel">
        {faqs.map((faq) => (
          <details key={faq.q}>
            <summary>{faq.q}</summary>
            <p>{faq.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function HomeSections() {
  return (
    <>
      <Story />
      <More />
      <Faq />
    </>
  );
}
