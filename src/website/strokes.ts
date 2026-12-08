import atlasUrl from "./castle-atlas.webp";
import atlas from "./castle-atlas.json";

/*
 * Draws oil paint stroke by stroke from a stroke list laid offline from a
 * library of painted stroke templates (castle-atlas.webp). The castle, the
 * painted objects and the paint that covers the story's first sentence all
 * draw this way, so every brush on the page is the same.
 *
 * Each stroke is 16 bytes: u16 x, y, angle (0..1 of the image and of a turn),
 * length, width (1/16384 of the image height), time; u8 r, g, b, template.
 * Time is ms for the castle and a 0..65535 pop order for the rest.
 */
export const RECORD = 16;

const VERT = `#version 300 es
in vec3 aXYA; in vec2 aLW; in float aT; in vec3 aRGB; in float aK;
uniform vec2 uRes, uOff, uImage, uWindow; uniform float uScale; uniform vec2 uJitter;
uniform vec4 uTpl[${atlas.templates.length}]; uniform float uMean[${atlas.templates.length}];
out vec2 vUV; flat out vec4 vTpl; flat out vec3 vCol; flat out float vMean;
void main(){
  // Only strokes whose time is inside the window show.
  if(aT<=uWindow.x||aT>uWindow.y){ gl_Position=vec4(2,2,2,1); return; }
  vec2 q=vec2(gl_VertexID&1,(gl_VertexID>>1)&1);
  int k=int(aK); vTpl=uTpl[k]; vMean=uMean[k];
  float ang=aXYA.z*6.2831853+uJitter.x, c=cos(ang), s=sin(ang);
  vec2 d=(q-.5)*aLW/16384.*uImage.y;
  vec2 p=aXYA.xy*uImage+vec2(c*d.x-s*d.y,s*d.x+c*d.y);
  vec2 px=p*uScale+uOff;
  gl_Position=vec4(px.x/uRes.x*2.-1.,1.-px.y/uRes.y*2.,0,1);
  vUV=q; vCol=aRGB*(1.+uJitter.y);
}`;

// The template's own light and shadow tint the stroke's color.
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uAtlas; uniform bool uPremul;
in vec2 vUV; flat in vec4 vTpl; flat in vec3 vCol; flat in float vMean;
out vec4 o;
void main(){
  vec4 t=texture(uAtlas,vTpl.xy+vUV*vTpl.zw);
  vec3 col=clamp(vCol*(1.+(t.r/vMean-1.)*${atlas.shade}),0.,1.);
  o=uPremul?vec4(col*t.a,t.a):vec4(col,t.a);
}`;

export function program(
  gl: WebGL2RenderingContext,
  vert: string,
  frag: string,
) {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : undefined;
}

let atlasImage: Promise<HTMLImageElement> | undefined;
function loadAtlas() {
  atlasImage ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", reject);
    image.src = atlasUrl;
  });
  return atlasImage;
}

export type Strokes = Awaited<ReturnType<typeof createStrokes>>;

/**
 * Loads a stroke list into `gl`. `header` is how many bytes come before the
 * first stroke. Returns null when the list or the atlas can't load.
 */
export async function createStrokes(
  gl: WebGL2RenderingContext,
  url: string,
  header: number,
) {
  const shader = program(gl, VERT, FRAG);
  const [data, picture] = await Promise.all([
    fetch(url).then((response) => response.arrayBuffer()),
    loadAtlas(),
  ]).catch(() => [undefined, undefined] as const);
  if (!shader || !data || !picture) return undefined;
  const view = new DataView(data);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindVertexArray(gl.createVertexArray());
  const loc = (name: string) => gl.getAttribLocation(shader, name);
  const attributes = [
    [loc("aXYA"), 3, gl.UNSIGNED_SHORT, true, 0],
    [loc("aLW"), 2, gl.UNSIGNED_SHORT, false, 6],
    [loc("aT"), 1, gl.UNSIGNED_SHORT, false, 10],
    [loc("aRGB"), 3, gl.UNSIGNED_BYTE, true, 12],
    [loc("aK"), 1, gl.UNSIGNED_BYTE, false, 15],
  ] as const;
  for (const [at] of attributes) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribDivisor(at, 1);
  }

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.useProgram(shader);
  const uniform = (name: string) => gl.getUniformLocation(shader, name);
  gl.uniform4fv(
    uniform("uTpl"),
    atlas.templates.flatMap((t) => [t.x, t.y, t.w, t.h]),
  );
  gl.uniform1fv(
    uniform("uMean"),
    atlas.templates.map((t) => t.mean),
  );
  gl.uniform1i(uniform("uAtlas"), 0);
  gl.uniform2f(uniform("uWindow"), -1, 65536);

  return {
    data,
    program: shader,
    uniform,
    /** The time of stroke `index`. */
    timeOf: (index: number) =>
      view.getUint16(header + index * RECORD + 10, true),
    /**
     * Fits an image of `image` px into a `w`×`h` canvas at `scale`, with its
     * top left at `off`.
     */
    place(
      w: number,
      h: number,
      image: readonly [number, number],
      scale: number,
      off: readonly [number, number],
    ) {
      gl.useProgram(shader);
      gl.uniform2f(uniform("uRes"), w, h);
      gl.uniform2f(uniform("uImage"), image[0], image[1]);
      gl.uniform1f(uniform("uScale"), scale);
      gl.uniform2f(uniform("uOff"), off[0], off[1]);
    },
    /** Draws `count` strokes from `first` into the bound framebuffer. */
    draw(first: number, count: number, premul: boolean, jitter = [0, 0]) {
      if (count <= 0) return;
      gl.useProgram(shader);
      gl.uniform1i(uniform("uPremul"), premul ? 1 : 0);
      gl.uniform2f(uniform("uJitter"), jitter[0]!, jitter[1]!);
      // WebGL has no base instance, so each draw points the attributes at its first stroke.
      for (const [at, size, type, normalized, offset] of attributes)
        gl.vertexAttribPointer(
          at,
          size,
          type,
          normalized,
          RECORD,
          header + first * RECORD + offset,
        );
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    },
  };
}
