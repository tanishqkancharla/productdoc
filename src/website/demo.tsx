import { createRoot } from "react-dom/client";
import { createPortal, flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Button, Check, Copy, MauiProvider, flex, themeStorageKey } from "maui";
import { useStyles } from "purse-styles";
import { promptCode } from "../landing/Mesh.tsx";
import { CodeBlock } from "../viewer/CodeBlock.tsx";
import { examplePrompt } from "./content.ts";
import {
  CommentMock,
  DiagramsMock,
  DocMock,
  PagesMock,
  ShareMock,
} from "./mocks.tsx";
import "../viewer/styles.css";

// The prompt sits on glass that castle.ts draws into the painting behind it,
// with a full-size copy button below it saying where the prompt goes.
function Prompt({ onReady }: { onReady: () => void }) {
  const className = useStyles(
    promptCode,
    flex({ direction: "column", alignItems: "center" }),
  );
  const [copied, setCopied] = useState(false);
  useLayoutEffect(onReady, [onReady]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <div className="prompt-glass">
        <div className={className}>
          <CodeBlock
            lang="text"
            source={examplePrompt}
            highlights={[]}
            notes={[]}
            title={undefined}
          />
        </div>
      </div>
      <div className="prompt-cta">
        <Button
          variant="primary"
          variantColor="purple"
          onPress={() => {
            // oxlint-disable-next-line typescript/no-floating-promises -- Press handlers cannot await; the label only changes once the write succeeds.
            void navigator.clipboard
              .writeText(examplePrompt)
              .then(() => setCopied(true));
          }}
        >
          {copied ? <Check size="sm" /> : <Copy size="sm" />}
          {copied ? "Copied" : "Copy prompt"}
        </Button>
        <p>Paste it into Claude Code, Codex, Amp or any agent.</p>
      </div>
    </>
  );
}

const mocks = {
  doc: DocMock,
  pages: PagesMock,
  diagrams: DiagramsMock,
  comment: CommentMock,
  share: ShareMock,
};

/**
 * Draws a mock once its slot is about a screen away. The mocks sit below the
 * hero, and their Mermaid layouts cost hundreds of milliseconds, so drawing
 * them at load would hold up the prompt and its highlighter.
 */
function NearMock(props: { slot: HTMLElement }) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(props.slot);
    return () => observer.disconnect();
  }, [props.slot]);
  // A card shows its picture finished; pointing at it plays the picture again.
  const [play, setPlay] = useState(0);
  useEffect(() => {
    const card = props.slot.closest(".feature");
    const replay = () => setPlay((count) => count + 1);
    card?.addEventListener("pointerenter", replay);
    // Without hover, a card plays each time most of it scrolls into view.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) replay();
      },
      { threshold: 0.7 },
    );
    if (card && matchMedia("(hover: none)").matches) observer.observe(card);
    return () => {
      card?.removeEventListener("pointerenter", replay);
      observer.disconnect();
    };
  }, [props.slot]);
  const Mock: (props: { play: number }) => ReactNode =
    mocks[props.slot.dataset.mock as keyof typeof mocks];
  return near ? createPortal(<Mock play={play} />, props.slot) : undefined;
}

/**
 * Replaces the server-rendered prompt with Maui's code block and its copy
 * button, and fills the homepage's UI mocks.
 */
export function mountPrompt(prompt: HTMLElement) {
  const fallback = prompt.firstElementChild;
  const enhanced = document.createElement("div");
  prompt.append(enhanced);
  const slots = [...document.querySelectorAll<HTMLElement>("[data-mock]")];
  // The site is always dark. Maui's provider reads its theme from storage when
  // it mounts, so hand it "dark" for that one render, then put back the
  // reader's own choice, which documents on this origin still follow.
  const stored = localStorage.getItem(themeStorageKey);
  localStorage.setItem(themeStorageKey, "dark");
  const root = createRoot(enhanced);
  flushSync(() =>
    root.render(
      <MauiProvider>
        <Prompt onReady={() => fallback?.remove()} />
        {slots.map((slot) => (
          <NearMock key={slot.dataset.mock} slot={slot} />
        ))}
      </MauiProvider>,
    ),
  );
  if (stored === null) localStorage.removeItem(themeStorageKey);
  else localStorage.setItem(themeStorageKey, stored);
}
