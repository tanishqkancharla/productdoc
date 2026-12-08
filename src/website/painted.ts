import { createStrokes } from "./strokes.ts";

/*
 * Painted objects, each a stroke list (paint/*.bin) drawn with the castle's
 * brushes. They sit fully painted. The story's objects get a stroke or two
 * repainted, turned and toned a touch, as you scroll past. The agents' card
 * paints in again when you point at it, groups of strokes popping in like
 * popcorn, then keeps repainting a stroke now and then while you stay.
 *
 * paint/<name>.bin: u32 count, u16 width, u16 height, then strokes whose time
 * is their pop order, 1..65535.
 */
const files = import.meta.glob<string>("./paint/*.bin", {
  query: "?url",
  import: "default",
});

type Piece = {
  /** Clears and draws every stroke whose pop order is within `shown`, 0 to 1. */
  paint: (shown: number) => void;
  /** Repaints `n` random strokes on top, slightly turned and toned. */
  noise: (n: number) => void;
};

async function load(canvas: HTMLCanvasElement, name: string) {
  const url = await files[`./paint/${name}.bin`]?.();
  // Kept between frames, so repainted strokes land on the finished piece.
  const gl =
    url &&
    canvas.getContext("webgl2", {
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
  const strokes = gl && url && (await createStrokes(gl, url, 8));
  if (!gl || !strokes) return;
  const count = new Uint32Array(strokes.data, 0, 1)[0]!;
  const size = new Uint16Array(strokes.data, 4, 2);
  const image = [size[0]!, size[1]!] as const;
  /** Sizes the canvas to its box; true when that cleared it. */
  const fit = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    const resized = canvas.width !== w || canvas.height !== h;
    if (resized) {
      canvas.width = w;
      canvas.height = h;
    }
    strokes.place(w, h, image, w / image[0], [0, 0]);
    // oxlint-disable-next-line unicorn/no-null -- WebGL names the screen with null.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return resized;
  };
  const piece: Piece = {
    paint(shown) {
      fit();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(strokes.uniform("uWindow"), -1, shown * 65535);
      strokes.draw(0, count, true);
    },
    noise(n) {
      if (fit()) piece.paint(1);
      gl.uniform2f(strokes.uniform("uWindow"), -1, 65536);
      for (let i = 0; i < n; i++)
        strokes.draw(Math.floor(Math.random() * count), 1, true, [
          (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 0.16,
        ]);
    },
  };
  return piece;
}

export function mountPainted() {
  // Without motion, objects sit fully painted and still.
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pieces: { relic: HTMLElement; piece: Piece }[] = [];

  for (const relic of document.querySelectorAll<HTMLElement>(".relic")) {
    const name = [...relic.classList]
      .find((c) => c.startsWith("relic-"))
      ?.slice(6);
    if (!name) continue;
    const canvas = document.createElement("canvas");
    relic.append(canvas);
    void load(canvas, name).then((piece) => {
      if (!piece) return;
      relic.classList.add("painted");
      piece.paint(1);
      pieces.push({ relic, piece });
      const card = relic.closest<HTMLElement>(".feature");
      if (card && !still) replayOn(card, piece);
    });
  }

  // Story objects: about one repainted stroke per 40px scrolled while in view.
  let lastY = scrollY;
  let travelled = 0;
  addEventListener(
    "scroll",
    () => {
      travelled += Math.abs(scrollY - lastY);
      lastY = scrollY;
      const n = Math.floor(travelled / 40);
      if (!n || still) return;
      travelled -= n * 40;
      for (const { relic, piece } of pieces) {
        if (relic.closest(".feature")) continue;
        const rect = relic.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < innerHeight)
          piece.noise(Math.min(3, n));
      }
    },
    { passive: true },
  );
  addEventListener("resize", () => {
    for (const { piece } of pieces) piece.paint(1);
  });
}

/**
 * Pointing at the card paints the piece in again over 1.4s, then repaints a
 * stroke every 150 to 400ms until the pointer leaves. Without hover, it plays
 * each time most of the card scrolls into view.
 */
function replayOn(card: HTMLElement, piece: Piece) {
  let frame = 0;
  let timer = 0;
  let hovered = false;
  const fidget = () => {
    piece.noise(Math.random() < 0.4 ? 2 : 1);
    timer = hovered ? window.setTimeout(fidget, 150 + Math.random() * 250) : 0;
  };
  const play = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    const start = performance.now();
    frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - start) / 1400);
      piece.paint(t);
      if (t < 1) frame = requestAnimationFrame(tick);
      else if (hovered) fidget();
    });
  };
  card.addEventListener("pointerenter", () => {
    hovered = true;
    play();
  });
  card.addEventListener("pointerleave", () => {
    hovered = false;
  });
  if (matchMedia("(hover: none)").matches)
    new IntersectionObserver(([entry]) => entry?.isIntersecting && play(), {
      threshold: 0.7,
    }).observe(card);
}
