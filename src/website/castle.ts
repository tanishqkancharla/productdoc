import strokesUrl from "./castle-strokes.bin?url";
import { createStrokes, program } from "./strokes.ts";

/*
 * The hero paints a night scene of a castle in oil, one real brush stroke at a
 * time (strokes.ts), in the order a few painters at once would lay them: the
 * violet sky, the teal glow, the pink clouds and the sea, while another paints
 * the castle dark to light on top. Once done, a stroke or two now and then
 * gets repainted slightly.
 *
 * castle-strokes.bin: two u32 counts (sky, then castle), then the strokes,
 * each layer sorted by time in ms.
 */
const IMAGE = [1440, 810] as const;
const BASE = [3 / 255, 5 / 255, 9 / 255] as const;

const COMPOSE_VERT = `#version 300 es
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0,1); }`;

// The castle layer always sits on the sky, whatever order the strokes land in.
// The prompt's glass is drawn here too: inside its rounded
// rectangle the painting is bent toward the rim, frosted, split slightly into
// color fringes, and lit along the edge, the way Aave builds its glass.
const COMPOSE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSky, uCastle; uniform vec2 uRes, uSkyShift, uCastleShift, uBleed;
uniform vec4 uLens; uniform float uRadius, uFrost, uDpr, uBend, uDepth, uRim, uFringe, uShow;
out vec4 o;
vec3 paint(vec2 px){
  // Under the pointer the castle drifts further than the sky, for depth.
  // Both are zoomed in by the largest drift, so a shifted layer never runs
  // out of paint at the canvas's edge.
  vec2 z=uRes*.5+(px-uRes*.5)*(1.-2.*uBleed/uRes);
  vec4 c=texture(uCastle,clamp((z-uCastleShift)/uRes,0.,1.));
  return texture(uSky,clamp((z-uSkyShift)/uRes,0.,1.)).rgb*(1.-c.a)+c.rgb;
}
float box(vec2 p){ vec2 b=uLens.zw*.5; vec2 q=abs(p)-b+uRadius; return length(max(q,0.))+min(max(q.x,q.y),0.)-uRadius; }
void main(){
  vec2 px=gl_FragCoord.xy;
  vec2 p=px-(uLens.xy+uLens.zw*.5);
  float d=uLens.z>0.?box(p):1.;
  if(d>=0.){ o=vec4(paint(px),1); return; }
  vec2 n=normalize(vec2(box(p+vec2(1,0))-box(p-vec2(1,0)),box(p+vec2(0,1))-box(p-vec2(0,1)))+1e-5);
  // How far in from the rim, 0 at the edge and 1 past the glass's curved border.
  float depth=uDepth*uDpr, t=clamp(-d/depth,0.,1.);
  float bend=pow(1.-t,2.5)*uBend*uDpr;
  vec2 off=n*bend;
  float r=uFrost*uDpr; vec3 col=vec3(0); float wsum=0.;
  for(int i=0;i<24;i++){
    float a=float(i)*2.39996, rr=r*sqrt((float(i)+.5)/24.);
    vec2 q=px+off+vec2(cos(a),sin(a))*rr;
    vec3 s=vec3(paint(q+off*uFringe).r,paint(q).g,paint(q-off*uFringe).b);
    col+=s; wsum+=1.;
  }
  col/=wsum;
  // A rim of light, brightest where the edge faces up and to the left.
  float rim=(1.-smoothstep(0.,2.5*uDpr,-d))*(.35+.65*max(dot(n,normalize(vec2(-1,1))),0.));
  col=col*1.08+rim*uRim;
  // While the prompt fades in, so does its glass.
  o=vec4(mix(paint(px),col,uShow),1);
}`;

// The prompt and its glass.
const lens = () => document.querySelector<HTMLElement>(".prompt-glass");
const prompt = () => document.querySelector<HTMLElement>(".hero .prompt");

type Layer = { first: number; count: number; drawn: number };

export async function mountCastle(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false });
  const compose = gl && program(gl, COMPOSE_VERT, COMPOSE_FRAG);
  const strokes = gl && compose && (await createStrokes(gl, strokesUrl, 8));
  if (!gl || !compose || !strokes) {
    canvas.classList.add("still");
    return;
  }
  const [skyCount, castleCount] = new Uint32Array(
    strokes.data,
    0,
    2,
  ) as unknown as [number, number];
  const timeOf = (index: number) => strokes.timeOf(index);
  const layers: [Layer, Layer] = [
    { first: 0, count: skyCount, drawn: 0 },
    { first: skyCount, count: castleCount, drawn: 0 },
  ];
  const end = Math.max(
    timeOf(skyCount - 1),
    timeOf(skyCount + castleCount - 1),
  );
  const composer: WebGLProgram = compose;
  gl.useProgram(composer);
  gl.uniform1i(gl.getUniformLocation(composer, "uSky"), 1);
  gl.uniform1i(gl.getUniformLocation(composer, "uCastle"), 2);

  // One canvas-sized layer each for the sky and the castle; strokes accumulate in them.
  const targets = [1, 2].map((unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const framebuffer = gl.createFramebuffer();
    return { unit, texture, framebuffer };
  });
  gl.activeTexture(gl.TEXTURE0);

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width === w && canvas.height === h && w) return false;
    canvas.width = w;
    canvas.height = h;
    for (const [i, target] of targets.entries()) {
      gl!.activeTexture(gl!.TEXTURE0 + target.unit);
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGBA,
        w,
        h,
        0,
        gl!.RGBA,
        gl!.UNSIGNED_BYTE,
        // oxlint-disable-next-line unicorn/no-null -- WebGL names the screen and empty textures with null.
        null,
      );
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, target.framebuffer);
      gl!.framebufferTexture2D(
        gl!.FRAMEBUFFER,
        gl!.COLOR_ATTACHMENT0,
        gl!.TEXTURE_2D,
        target.texture,
        0,
      );
      if (i) gl!.clearColor(0, 0, 0, 0);
      else gl!.clearColor(BASE[0], BASE[1], BASE[2], 1);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
    }
    gl!.activeTexture(gl!.TEXTURE0);
    // Cover-fit the painting; narrow screens keep its right side, where the castle is.
    const scale = Math.max(w / IMAGE[0], h / IMAGE[1]) / 0.94;
    const focusX = w / h < IMAGE[0] / IMAGE[1] ? 0.9 : 0.5;
    strokes!.place(w, h, IMAGE, scale, [
      (w - IMAGE[0] * scale) * focusX,
      (h - IMAGE[1] * scale) * 0.5,
    ]);
    gl!.useProgram(composer);
    gl!.uniform2f(gl!.getUniformLocation(composer, "uRes"), w, h);
    return true;
  }

  function paint(layer: 0 | 1, first: number, count: number, jitter = [0, 0]) {
    if (count <= 0) return;
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, targets[layer]!.framebuffer);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.enable(gl!.BLEND);
    if (layer) gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    else gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);
    strokes!.draw(first, count, layer === 1, jitter);
  }

  // The prompt's glass, in this canvas's pixels. Its look comes from CSS
  // variables on the hero, so ?dial can tune it.
  const hero = canvas.closest<HTMLElement>(".hero");
  /** The pointer's pull on the paint, -1 to 1 each way; see the hover below. */
  const drift = { x: 0, y: 0, toX: 0, toY: 0 };
  const glassVar = (name: string) =>
    Number(
      getComputedStyle(hero ?? canvas).getPropertyValue(`--glass-${name}`),
    ) || 0;

  function show() {
    gl!.disable(gl!.BLEND);
    gl!.useProgram(composer);
    const cu = (name: string) => gl!.getUniformLocation(composer, name);
    const rect = lens()?.getBoundingClientRect();
    const box = canvas.getBoundingClientRect();
    const dpr = canvas.width / (box.width || 1);
    gl!.uniform4f(
      cu("uLens"),
      rect ? (rect.left - box.left) * dpr : 0,
      rect ? (box.bottom - rect.bottom) * dpr : 0,
      rect ? rect.width * dpr : 0,
      rect ? rect.height * dpr : 0,
    );
    gl!.uniform1f(cu("uRadius"), glassVar("radius") * dpr);
    gl!.uniform1f(cu("uFrost"), glassVar("frost"));
    gl!.uniform1f(cu("uBend"), glassVar("bend"));
    gl!.uniform1f(cu("uDepth"), glassVar("depth"));
    gl!.uniform1f(cu("uRim"), glassVar("rim"));
    gl!.uniform1f(cu("uFringe"), glassVar("fringe"));
    const el = prompt();
    gl!.uniform1f(cu("uShow"), el ? Number(getComputedStyle(el).opacity) : 1);
    gl!.uniform1f(cu("uDpr"), dpr);
    gl!.uniform2f(cu("uSkyShift"), drift.x * 5 * dpr, -drift.y * 4 * dpr);
    gl!.uniform2f(cu("uCastleShift"), drift.x * 14 * dpr, -drift.y * 9 * dpr);
    // Always zoomed by the castle's largest drift, so the first hover never
    // jumps the picture and no drift shows an edge.
    gl!.uniform2f(cu("uBleed"), 14 * dpr, 9 * dpr);
    // oxlint-disable-next-line unicorn/no-null -- WebGL names the screen and empty textures with null.
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  // Lay every stroke due by `ms`; after a resize, lay them all again.
  function catchUp(ms: number) {
    const fresh = resize();
    for (const [i, layer] of layers.entries()) {
      if (fresh) layer.drawn = 0;
      let next = layer.drawn;
      while (next < layer.count && timeOf(layer.first + next) <= ms) next++;
      paint(i as 0 | 1, layer.first + layer.drawn, next - layer.drawn);
      layer.drawn = next;
    }
    show();
  }

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) {
    catchUp(Infinity);
    new ResizeObserver(() => catchUp(Infinity)).observe(canvas);
    return;
  }

  let visible = true;
  new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
  }).observe(canvas);
  // The painting starts with the hero's copy, once its fonts are in, and is
  // stretched to --paint-length. Strokes that arrive late land at once.
  const seconds = (name: string) =>
    parseFloat(getComputedStyle(hero ?? canvas).getPropertyValue(name)) * 1000;
  const root = document.documentElement;
  const fontsIn = new Promise<void>((resolve) => {
    if (root.dataset.fonts !== "loading") return resolve();
    new MutationObserver((_, observer) => {
      if (root.dataset.fonts === "loading") return;
      observer.disconnect();
      resolve();
    }).observe(root, { attributeFilter: ["data-fonts"] });
  });
  await fontsIn;
  const copyStart = () => seconds("--enter-start") || 0;
  let start = Number(root.dataset.fontsAt ?? performance.now()) + copyStart();
  let ms = 0;
  let painting = true;
  let repainting = false;
  new ResizeObserver(() => catchUp(ms)).observe(canvas);
  function frame(now: number) {
    painting = true;
    const stretch = end / (seconds("--paint-length") || end);
    ms = Math.max(0, (now - start) * stretch);
    catchUp(ms);
    if (ms <= end) return requestAnimationFrame(frame);
    painting = false;
    if (!repainting) {
      repainting = true;
      setTimeout(repaint, 900);
    }
  }
  requestAnimationFrame(frame);

  // The glass follows the prompt while it moves or the hero is tuned.
  let following = 0;
  function follow() {
    if (following) return;
    following = requestAnimationFrame(function tick() {
      show();
      following = prompt()
        ?.getAnimations()
        .some((a) => a.playState === "running")
        ? requestAnimationFrame(tick)
        : 0;
    });
  }
  hero?.addEventListener("animationstart", follow);
  addEventListener("hero-change", () => requestAnimationFrame(show));
  addEventListener("resize", follow);
  // ?dial replays the painting from a bare canvas.
  addEventListener("hero-replay", () => {
    for (const layer of layers) layer.drawn = 0;
    canvas.width = 0;
    start = performance.now() + copyStart();
    ms = 0;
    if (!painting) requestAnimationFrame(frame);
  });

  // Pointing at the hero shifts the paint: the layers drift against the
  // pointer, the castle more than the sky, easing toward it each frame.
  let hovering = false;
  let drifting = 0;
  function ease() {
    drift.x += (drift.toX - drift.x) * 0.08;
    drift.y += (drift.toY - drift.y) * 0.08;
    show();
    const moving =
      Math.abs(drift.toX - drift.x) + Math.abs(drift.toY - drift.y) > 0.002;
    drifting = moving ? requestAnimationFrame(ease) : 0;
  }
  hero?.addEventListener("pointermove", (event) => {
    if (still || event.pointerType !== "mouse") return;
    hovering = true;
    const box = hero.getBoundingClientRect();
    drift.toX = -((event.clientX - box.left) / box.width - 0.5) * 2;
    drift.toY = -((event.clientY - box.top) / box.height - 0.5) * 2;
    if (!drifting) drifting = requestAnimationFrame(ease);
  });
  hero?.addEventListener("pointerleave", () => {
    hovering = false;
    drift.toX = 0;
    drift.toY = 0;
    if (!drifting) drifting = requestAnimationFrame(ease);
  });

  // Now and then one or two strokes get repainted, turned and toned a touch;
  // while the pointer is on the hero, much more often.
  function repaint() {
    if (visible && !document.hidden && !painting) {
      for (let n = Math.random() < 0.4 ? 2 : 1; n > 0; n--) {
        const layer = Math.random() < 0.7 ? 0 : 1;
        const { first, count } = layers[layer];
        paint(layer, first + Math.floor(Math.random() * count), 1, [
          (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 0.12,
        ]);
      }
      show();
    }
    setTimeout(
      repaint,
      hovering ? 90 + Math.random() * 160 : 500 + Math.random() * 900,
    );
  }
}
