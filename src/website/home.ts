import { stops } from "./sections.tsx";

/*
 * Homepage motion that CSS can't do alone. Everything else on the homepage
 * runs on the browser's scroll timeline in home.css.
 */

/** Where the prompt is written in full and the document opens, as a share of the story's pinned scroll. */
const OPEN = 0.69;

/** How long a reader sits idle on a beat before the scroll cue returns. */
const IDLE_SCROLL_MS = 4000;

export function mountHome() {
  const story = document.querySelector<HTMLElement>(".story");
  if (!story) return;
  if (
    matchMedia("(prefers-reduced-motion: no-preference)").matches &&
    CSS.supports("animation-timeline: view()")
  )
    openDocument(story);
  tour(story);
  tiltDocument();
  watchScrollCue(story);
}

/**
 * Hides the scroll cue once the reader scrolls, then fades it back in after a
 * pause on any pinned story or tour beat until they scroll or interact again.
 */
function watchScrollCue(story: HTMLElement) {
  const root = document.documentElement;
  let timer = 0;
  let appFrame: HTMLIFrameElement | undefined;
  let appDoc: Document | undefined;

  const onBeat = () => {
    if (scrollY <= 40) return false;
    if (document.querySelector('[aria-modal="true"]')) return false;
    const end = story.offsetTop + story.offsetHeight - innerHeight;
    return end > story.offsetTop && scrollY < end;
  };

  const reset = () => {
    clearTimeout(timer);
    root.removeAttribute("data-scroll-idle");
    if (!onBeat()) return;
    timer = window.setTimeout(() => {
      if (onBeat()) root.setAttribute("data-scroll-idle", "");
    }, IDLE_SCROLL_MS);
  };

  const onScroll = () => {
    root.toggleAttribute("data-scrolled", scrollY > 40);
    reset();
  };

  const onInput = (event: Event) => {
    // Only a person's own clicks/keys postpone the cue, not autoplay steps.
    if (!event.isTrusted) return;
    if (scrollY > 40) reset();
  };

  const bindFrameDoc = () => {
    const doc = appFrame?.contentDocument;
    if (!doc || doc === appDoc) return;
    appDoc?.removeEventListener("pointerdown", onInput);
    appDoc?.removeEventListener("keydown", onInput);
    appDoc = doc;
    appDoc.addEventListener("pointerdown", onInput);
    appDoc.addEventListener("keydown", onInput);
  };

  const watchFrame = () => {
    const frame = story.querySelector<HTMLIFrameElement>(
      "[data-productdoc-kind='flow'] iframe",
    );
    if (!frame) return;
    if (frame !== appFrame) {
      appFrame?.removeEventListener("load", bindFrameDoc);
      appFrame = frame;
      appFrame.addEventListener("load", bindFrameDoc);
    }
    bindFrameDoc();
  };

  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll, { passive: true });
  addEventListener("pointerdown", onInput, { passive: true });
  addEventListener("keydown", onInput, { passive: true });
  addEventListener("wheel", onInput, { passive: true });
  addEventListener("touchstart", onInput, { passive: true });
  new MutationObserver(watchFrame).observe(story, {
    childList: true,
    subtree: true,
  });
  watchFrame();
  onScroll();
}

/**
 * Past the end of the prompt, the document opens on its own timer (home.css's
 * transitions), however fast you scroll; scrolling back above closes it.
 */
function openDocument(story: HTMLElement) {
  const update = () => {
    const start = story.offsetTop - 52;
    const clock = story.querySelector<HTMLElement>(".story-clock");
    const length = (clock?.offsetHeight ?? 0) - (innerHeight - 52);
    if (scrollY >= start + length * OPEN) story.dataset.doc = "open";
    else delete story.dataset.doc;
  };
  addEventListener("scroll", update, { passive: true });
  update();
}

/**
 * Runs the tour once the document is open: moves the document to the current
 * stop's block, dims the rest, shows that stop's note in the sentence's place,
 * and, once the document settles, rings the part the note means and highlights
 * the words in the note that name it.
 */
function tour(story: HTMLElement) {
  const clock = story.querySelector<HTMLElement>(".tour-clock");
  const slot = story.querySelector<HTMLElement>(".peek-doc");
  const stage = story.querySelector<HTMLElement>(".story-stage");
  const ring = story.querySelector<HTMLElement>(".tour-ring");
  const scribble = story.querySelector<SVGSVGElement>(".tour-scribble");
  const win = story.querySelector<HTMLElement>(".peek-window");
  const notes = [...story.querySelectorAll<HTMLElement>(".tour-note")];
  if (!clock || !slot || !stage || !ring || !win) return;
  let shown = -1;
  let timer = 0;
  let stopFlow: (() => void) | undefined;
  // Rings the current stop again, for when its block changes size.
  let pointed: (() => void) | undefined;
  // Moves the document to the current stop's heading.
  let shift: (() => void) | undefined;
  // Diagrams lay themselves out again as they settle; the document and the
  // ring follow.
  const resized = new ResizeObserver(() => {
    shift?.();
    pointed?.();
  });

  const hide = () => {
    clearTimeout(timer);
    stopFlow?.();
    stopFlow = undefined;
    pointed = undefined;
    shift = undefined;
    ring.removeAttribute("data-on");
    scribble?.removeAttribute("data-on");
    for (const word of story.querySelectorAll("[data-mark]"))
      for (const name of ["data-mark", "data-mark-start", "data-mark-end"])
        word.removeAttribute(name);
  };

  const update = () => {
    const start = story.offsetTop + clock.offsetTop - 52;
    const length = Math.max(1, clock.offsetHeight - (innerHeight - 52));
    const at = (scrollY - start) / length;
    const stop =
      at < 0 ? -1 : Math.min(stops.length - 1, Math.floor(at * stops.length));
    if (stop === shown) return;
    shown = stop;
    hide();
    for (const [i, note] of notes.entries())
      note.toggleAttribute("data-active", i === stop);
    const blocks = slot.querySelector<HTMLElement>("[data-tour]");
    if (stop < 0) {
      delete story.dataset.stop;
      if (blocks) {
        blocks.style.removeProperty("--shift");
        for (const child of blocks.children) child.removeAttribute("data-dim");
      }
      return;
    }
    story.dataset.stop = String(stop);
    const heading = [...slot.querySelectorAll("h2")].find(
      (h) => h.textContent?.trim() === stops[stop]!.heading,
    );
    if (!heading) return;
    const parent = heading.parentElement!;
    parent.setAttribute("data-tour", "");
    // The blocks from this stop's heading up to the next one stay bright.
    let inside = false;
    for (const child of parent.children) {
      if (child.tagName === "H2") inside = child === heading;
      child.toggleAttribute("data-dim", !inside);
    }
    const first = parent.firstElementChild as HTMLElement | null;
    shift = () => {
      const top = heading.offsetTop - (first?.offsetTop ?? 0);
      const inset =
        stops[stop]!.heading === "The sign-in page"
          ? innerWidth <= 720
            ? -62
            : -16
          : 24;
      parent.style.setProperty("--shift", `${-Math.max(0, top - inset)}px`);
    };
    shift();
    resized.disconnect();
    for (const child of parent.children) resized.observe(child);
    if (stops[stop]!.heading === "The sign-in page") {
      const flow = parent.querySelector<HTMLElement>(
        "[data-productdoc-kind='flow']",
      );
      if (flow) stopFlow = replaySignIn(flow);
    }
    // Point once the document has moved and flattened.
    timer = window.setTimeout(() => {
      pointed = () => point(heading, stops[stop]!);
      pointed();
    }, 900);
  };

  function point(heading: HTMLElement, stop: (typeof stops)[number]) {
    const section: Element[] = [];
    for (
      let el = heading.nextElementSibling;
      el && el.tagName !== "H2";
      el = el.nextElementSibling
    )
      section.push(el);
    let target: Element | undefined = section[0];
    if (stop.target) {
      const found = section
        .flatMap((el) => [...el.querySelectorAll("*")])
        .filter((el) => el.textContent?.includes(stop.target!))
        .toSorted((a, b) => a.textContent!.length - b.textContent!.length)[0];
      if (found) {
        target = found.closest("g.node, .node") ?? found;
        if (stop.row) {
          // Widen to the whole line it sits on.
          const box = section[0]!.getBoundingClientRect();
          while (
            target.parentElement &&
            !section.includes(target) &&
            target.getBoundingClientRect().width < box.width * 0.6
          )
            target = target.parentElement;
        }
      }
    }
    if (!target) return;
    const s = stage!.getBoundingClientRect();
    const w = win!.getBoundingClientRect();
    const t = target.getBoundingClientRect();
    const pad = 6;
    // Kept inside the document window.
    const left = Math.max(t.left - pad, w.left + 4);
    const right = Math.min(t.right + pad, w.right - 4);
    const top = Math.max(t.top - pad, w.top + 4);
    const bottom = Math.min(t.bottom + pad, w.bottom - 4);
    if (right <= left || bottom <= top) return;
    Object.assign(ring!.style, {
      left: `${left - s.left}px`,
      top: `${top - s.top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    });
    // Highlight the words in the note that name what's ringed.
    const want = stop.mark.split(" ").map(clean);
    const words = [
      ...(notes[shown]?.querySelectorAll<HTMLElement>(".word") ?? []),
    ];
    const at = words.findIndex((_, i) =>
      want.every((word, j) => clean(words[i + j]?.textContent ?? "") === word),
    );
    // One band: words join across the spaces, rounded only at its two ends.
    for (const [i, word] of words.entries()) {
      const inside = at >= 0 && i >= at && i < at + want.length;
      word.toggleAttribute("data-mark", inside);
      word.toggleAttribute("data-mark-start", inside && i === at);
      word.toggleAttribute(
        "data-mark-end",
        inside && i === at + want.length - 1,
      );
    }
    ring!.setAttribute("data-on", "");
    if (stop.scribble && scribble) {
      // The flow's sidebar leaves room below its states on desktop. On
      // phones it becomes a compact strip, so don't cover the live form.
      const sidebar = section
        .flatMap((el) => [...el.querySelectorAll("[data-states-sidebar]")])[0]
        ?.getBoundingClientRect();
      if (sidebar && sidebar.height < 140) {
        scribble.removeAttribute("data-on");
        return;
      }
      const frame = section
        .flatMap((el) => [...el.querySelectorAll("iframe")])[0]
        ?.getBoundingClientRect();
      const wide = frame !== undefined && frame.width >= 560;
      const middle = frame ? frame.left + frame.width / 2 : left;
      const x = sidebar ? sidebar.left + 16 : wide ? middle + 150 : middle - 50;
      const y = sidebar
        ? sidebar.bottom - 86
        : wide
          ? frame!.top + frame!.height / 2 - 30
          : (frame?.bottom ?? bottom) - 30;
      scribble.querySelector("text")!.textContent = stop.scribble;
      scribble.style.left = `${x - s.left}px`;
      scribble.style.top = `${y - s.top}px`;
      scribble.toggleAttribute("data-wide", Boolean(sidebar) || wide);
      scribble.setAttribute("data-on", "");
    }
  }

  // The window flattens and the document slides on after the ring's first
  // placement; ring again once they end.
  win.addEventListener("transitionend", () => pointed?.());
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", () => {
    shown = -1;
    update();
  });
  // The viewer draws the document a little after the page loads.
  new MutationObserver(() => {
    if (shown >= 0 && !slot.querySelector("[data-tour]")) {
      shown = -1;
      update();
    }
  }).observe(slot, { childList: true, subtree: true });
  update();
}

const clean = (word: string) => word.replace(/[^\w']/g, "").toLowerCase();

/** Tour both sign-in paths automatically, yielding as soon as the reader takes over. */
function replaySignIn(flow: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Walk existing-account linking, then return to Google's chooser for a new account.
  const steps = [1, 2, 3, 1, 4, 0];
  let at = 0;
  let app: Document | undefined;
  let timer = window.setTimeout(next, 1600);
  function next() {
    const buttons = flow.querySelectorAll<HTMLButtonElement>(
      "nav[aria-label='Every state'] button",
    );
    const frame = flow.querySelector<HTMLIFrameElement>("iframe");
    if (
      !frame?.contentDocument?.querySelector("button") ||
      flow.querySelector("[aria-label='Playing the step']")
    ) {
      timer = window.setTimeout(next, 350);
      return;
    }
    if (at === 0 && document.activeElement === frame) {
      stop();
      return;
    }
    app = frame.contentDocument;
    app.addEventListener("pointerdown", input);
    app.addEventListener("keydown", input);
    const target = steps[at]!;
    // If the reader scrolled back while the flow was already mid-journey, reset first.
    if (at === 0 && buttons[0]?.getAttribute("aria-current") !== "step") {
      buttons[0]!.click();
      timer = window.setTimeout(next, 1800);
      return;
    }
    buttons[target]!.click();
    at = (at + 1) % steps.length;
    timer = window.setTimeout(next, target === 0 ? 2200 : 2400);
  }
  const stop = () => {
    clearTimeout(timer);
    flow.removeEventListener("pointerdown", stop);
    flow.removeEventListener("keydown", stop);
    app?.removeEventListener("pointerdown", input);
    app?.removeEventListener("keydown", input);
  };
  const input = (event: Event) => {
    // Story plays send synthetic clicks; only a person's input takes over.
    if (event.isTrusted) stop();
  };
  flow.addEventListener("pointerdown", stop);
  flow.addEventListener("keydown", stop);
  return stop;
}

/** The example document leans a little toward the pointer. */
function tiltDocument() {
  const peek = document.querySelector<HTMLElement>(".peek");
  if (
    !peek ||
    !matchMedia("(prefers-reduced-motion: no-preference)").matches ||
    !matchMedia("(pointer: fine)").matches
  )
    return;
  addEventListener("pointermove", (event) => {
    const x = event.clientX / innerWidth - 0.5;
    const y = event.clientY / innerHeight - 0.5;
    peek.style.setProperty("--tilt-x", `${(-y * 4).toFixed(2)}deg`);
    peek.style.setProperty("--tilt-y", `${(x * 6).toFixed(2)}deg`);
  });
}
