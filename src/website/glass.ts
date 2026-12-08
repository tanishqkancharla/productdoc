/*
 * The feature cards' glass, built the same way as the hero prompt's (castle.ts)
 * and tuned by the same --glass-* values on the hero. A fixed canvas over the
 * aurora draws only inside each card: the aurora there is bent toward the rim,
 * frosted, split slightly into color fringes, and lit along the edge. It reads
 * the aurora's image, position, and fade from its computed style, so it lines
 * up with the CSS aurora around it.
 */

const MAX = 8;
/** Everything drawn on glass: the feature cards and the questions' panel. */
const GLASS = ".feature, .faq-panel";

const VERT = `#version 300 es
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0,1); }`;

// Everything is in CSS pixels, y down, so rects come straight from the DOM.
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uSky; uniform vec2 uView, uSkyPos, uSkySize; uniform vec3 uPaper;
uniform float uDpr, uOpacity, uRadius, uFrost, uBend, uDepth, uRim, uFringe;
uniform vec4 uCards[${MAX}]; uniform int uCount;
out vec4 o;
vec3 paint(vec2 p){
  vec3 sky=texture(uSky,(p-uSkyPos)/uSkySize).rgb;
  return mix(uPaper,sky,uOpacity);
}
float box(vec2 p, vec4 r){ vec2 b=r.zw*.5; vec2 q=abs(p-r.xy-b)-b+uRadius; return length(max(q,0.))+min(max(q.x,q.y),0.)-uRadius; }
void main(){
  vec2 px=vec2(gl_FragCoord.x, uView.y*uDpr-gl_FragCoord.y)/uDpr;
  int k=-1; float d=1e9;
  for(int i=0;i<${MAX};i++){ if(i>=uCount) break; float e=box(px,uCards[i]); if(e<d){ d=e; k=i; } }
  float cover=clamp(.5-d*uDpr,0.,1.);
  if(cover<=0.){ o=vec4(0); return; }
  vec4 r=uCards[k];
  vec2 n=normalize(vec2(box(px+vec2(1,0),r)-box(px-vec2(1,0),r),box(px+vec2(0,1),r)-box(px-vec2(0,1),r))+1e-5);
  // How far in from the rim, 0 at the edge and 1 past the glass's curved border.
  float t=clamp(-d/max(uDepth,1e-3),0.,1.);
  vec2 off=n*pow(1.-t,2.5)*uBend;
  vec3 col=vec3(0);
  for(int i=0;i<24;i++){
    float a=float(i)*2.39996, rr=uFrost*sqrt((float(i)+.5)/24.);
    vec2 q=px+off+vec2(cos(a),sin(a))*rr;
    col+=vec3(paint(q+off*uFringe).r,paint(q).g,paint(q-off*uFringe).b);
  }
  col/=24.;
  // A rim of light, brightest where the edge faces up and to the left.
  float rim=(1.-smoothstep(0.,2.5,-d))*(.35+.65*max(dot(n,normalize(vec2(-1,-1))),0.));
  col=col*1.08+rim*uRim;
  o=vec4(col*cover,cover);
}`;

export function mountGlass() {
  const aurora = document.querySelector<HTMLElement>(".aurora");
  const sections = [...document.querySelectorAll<HTMLElement>(".more, .faq")];
  const section = sections[0];
  const hero = document.querySelector<HTMLElement>(".hero");
  if (!aurora || !section) return;
  const canvas = document.createElement("canvas");
  canvas.className = "glass-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true });
  if (!gl) return;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  const u = (name: string) => gl.getUniformLocation(program, name);

  const texture = gl.createTexture();
  let image: HTMLImageElement | undefined;
  let source = "";
  // The aurora swaps its image on phones; follow whichever it shows.
  function loadSky() {
    const url = /url\("?([^")]+)"?\)/.exec(
      getComputedStyle(aurora!).backgroundImage,
    )?.[1];
    if (!url || url === source) return;
    source = url;
    const next = new Image();
    next.addEventListener("load", () => {
      if (source !== url) return;
      image = next;
      gl!.bindTexture(gl!.TEXTURE_2D, texture);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      gl!.texImage2D(
        gl!.TEXTURE_2D,
        0,
        gl!.RGB,
        gl!.RGB,
        gl!.UNSIGNED_BYTE,
        next,
      );
      // The cards keep their CSS frost until the glass can draw.
      document.documentElement.dataset.glass = "on";
      queue();
    });
    next.src = url;
  }

  const paper = (() => {
    const hex = getComputedStyle(document.documentElement)
      .getPropertyValue("--paper")
      .trim()
      .replace("#", "");
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255 || 0);
  })();
  const glassVar = (name: string) =>
    Number(
      getComputedStyle(hero ?? section).getPropertyValue(`--glass-${name}`),
    ) || 0;

  function draw() {
    frame = 0;
    loadSky();
    const w = innerWidth;
    const h = innerHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr))
      canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr))
      canvas.height = Math.round(h * dpr);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    if (!image) return;
    const cards = [...document.querySelectorAll<HTMLElement>(GLASS)]
      .map((card) => card.getBoundingClientRect())
      .filter((r) => r.bottom > 0 && r.top < h)
      .slice(0, MAX);
    if (cards.length === 0) return;
    // The aurora is cover-fit, centered across, at its animated position down.
    const style = getComputedStyle(aurora!);
    const scale = Math.max(w / image.width, h / image.height);
    const sw = image.width * scale;
    const sh = image.height * scale;
    const y = parseFloat(style.backgroundPositionY) / 100 || 0;
    gl!.useProgram(program);
    gl!.uniform2f(u("uView"), w, h);
    gl!.uniform1f(u("uDpr"), dpr);
    gl!.uniform2f(u("uSkyPos"), (w - sw) / 2, (h - sh) * y);
    gl!.uniform2f(u("uSkySize"), sw, sh);
    gl!.uniform3f(u("uPaper"), paper[0]!, paper[1]!, paper[2]!);
    gl!.uniform1f(u("uOpacity"), Number(style.opacity));
    gl!.uniform1f(
      u("uRadius"),
      parseFloat(
        getComputedStyle(document.querySelector(".feature") ?? section!)
          .borderTopLeftRadius,
      ) || 0,
    );
    gl!.uniform1f(u("uFrost"), glassVar("frost"));
    gl!.uniform1f(u("uBend"), glassVar("bend"));
    gl!.uniform1f(u("uDepth"), glassVar("depth"));
    gl!.uniform1f(u("uRim"), glassVar("rim"));
    gl!.uniform1f(u("uFringe"), glassVar("fringe"));
    gl!.uniform1i(u("uCount"), cards.length);
    gl!.uniform4fv(
      u("uCards"),
      cards.flatMap((r) => [r.left, r.top, r.width, r.height]),
    );
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    gl!.uniform1i(u("uSky"), 0);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  let frame = 0;
  let near = false;
  function queue() {
    if (near && !frame) frame = requestAnimationFrame(draw);
  }
  aurora.after(canvas);
  // Only while the cards are on or near the screen.
  const nearby = new Set<Element>();
  const watch = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) nearby.add(entry.target);
        else nearby.delete(entry.target);
      near = nearby.size > 0;
      canvas.hidden = !near;
      queue();
    },
    { rootMargin: "50% 0px" },
  );
  for (const each of sections) watch.observe(each);
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  // The cards' pictures draw in after load and can change their size.
  const resized = new ResizeObserver(queue);
  for (const each of sections) resized.observe(each);
}
