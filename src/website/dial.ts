import { createDialKit, createDialRoot } from "dialkit/vanilla";
import "dialkit/vanilla/styles.css";

/*
 * ?dial on the homepage opens a panel to tune the hero: its entrance, the
 * layout of its copy, and the prompt's glass. Every control writes a CSS
 * variable on the hero (site.css); the painting reads the glass ones.
 */
export function mountDial() {
  const hero = document.querySelector<HTMLElement>(".hero");
  if (!hero) return;
  createDialRoot({ position: "top-right", defaultOpen: true, theme: "dark" });
  const kit = createDialKit(
    "Hero",
    {
      entrance: {
        start: [0.2, 0, 3, 0.05],
        paint: [2.8, 0.5, 8, 0.1],
        stagger: [0.12, 0, 0.8, 0.01],
        motion: { type: "easing", duration: 0.9, ease: [0.22, 1, 0.36, 1] },
        rise: [16, 0, 80, 1],
        blur: [8, 0, 30, 1],
        replay: { type: "action", label: "Replay" },
      },
      layout: {
        x: [0, -200, 400, 1],
        top: [132, 40, 420, 1],
        headline: [72, 32, 128, 1],
        intro: [21, 12, 36, 1],
        introGap: [28, 0, 100, 1],
        promptGap: [38, 0, 140, 1],
        promptWidth: [500, 280, 840, 1],
        sideFade: [0.8, 0, 1, 0.01],
      },
      glass: {
        frost: [14, 0, 30, 0.5],
        bend: [28, 0, 80, 1],
        depth: [14, 2, 40, 1],
        rim: [0.28, 0, 1, 0.01],
        fringe: [0.08, 0, 0.3, 0.01],
        tint: [0.04, 0, 0.2, 0.01],
      },
    },
    {
      onAction: () => {
        // Restart the painting and every entrance from the top.
        for (const el of hero.querySelectorAll<HTMLElement>(
          "h1, h1 em, p, .prompt",
        ))
          for (const animation of el.getAnimations()) {
            animation.cancel();
            animation.play();
          }
        dispatchEvent(new Event("hero-replay"));
      },
    },
  );
  kit.subscribe(({ entrance, layout, glass }) => {
    const set = (name: string, value: string | number) =>
      hero.style.setProperty(`--${name}`, String(value));
    const motion = entrance.motion as { duration?: number; ease?: number[] };
    set("enter-start", `${entrance.start}s`);
    set("paint-length", `${entrance.paint}s`);
    set("enter-stagger", `${entrance.stagger}s`);
    set("enter-duration", `${motion.duration ?? 0.9}s`);
    set(
      "enter-ease",
      `cubic-bezier(${(motion.ease ?? [0.22, 1, 0.36, 1]).join(",")})`,
    );
    set("enter-rise", `${entrance.rise}px`);
    set("enter-blur", `${entrance.blur}px`);
    set("hero-x", `${layout.x}px`);
    set("hero-top", `${layout.top}px`);
    set("head-size", `${layout.headline}px`);
    set("intro-size", `${layout.intro}px`);
    set("intro-gap", `${layout.introGap}px`);
    set("prompt-gap", `${layout.promptGap}px`);
    set("prompt-width", `${layout.promptWidth}px`);
    set("veil-side", layout.sideFade);
    for (const [name, value] of Object.entries(glass))
      set(`glass-${name}`, value);
    dispatchEvent(new Event("hero-change"));
  });
}
