import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { devAppOrigin, isHtmlRef, parsePreviewFileRef } from "./parseFence.js";
import { collectFences, type ViewerDocument } from "./parseViewer.js";

/** `.productdoc/previews.json` (or legacy `.product-doc/previews.json`): commands that write a repo's preview files as static files, with a `previews.html` that renders them. */
export type PreviewBuildConfig = {
  /** Writes the static files to $PRODUCT_DOC_OUT, then exits. */
  build: string;
  /** The same, rebuilding on every change; `serve` runs it when it is set. */
  watch?: string;
};

export type PreviewBuild = {
  /** The directory holding `.productdoc/` (or legacy `.product-doc/`); the commands run here. */
  root: string;
  file: string;
  config: PreviewBuildConfig;
};

/** Where `serve` hosts the build's files. */
export const PREVIEW_BUILD_PATH = "/__productdoc/previews/";

const PREVIEW_CONFIG_FILES = [
  ".productdoc/previews.json",
  ".product-doc/previews.json",
] as const;

/** The nearest `.productdoc/previews.json` (or legacy `.product-doc/previews.json`) at or above `specDir`, or why it can't be read. */
export async function findPreviewBuild(
  specDir: string,
): Promise<PreviewBuild | Error | undefined> {
  let dir = path.resolve(specDir);
  for (;;) {
    for (const rel of PREVIEW_CONFIG_FILES) {
      const file = path.join(dir, rel);
      const text = await fs.readFile(file, "utf8").catch(() => undefined);
      if (text !== undefined) {
        const config = parsePreviewBuildConfig(text);
        return config instanceof Error
          ? new Error(`${file}: ${config.message}`)
          : { root: dir, file, config };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function parsePreviewBuildConfig(text: string): PreviewBuildConfig | Error {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  if (typeof value !== "object" || value === null)
    return new Error("the file is not a JSON object");
  const { build, watch } = value as Record<string, unknown>;
  if (typeof build !== "string" || build.trim() === "")
    return new Error(
      'build is the command that writes the previews to $PRODUCT_DOC_OUT, such as "vite build --config .productdoc/vite.config.ts"',
    );
  if (watch !== undefined && typeof watch !== "string")
    return new Error("watch is a command string");
  return watch === undefined ? { build } : { build, watch };
}

/** The preview page for a spec: the build's `previews.html`, told which spec's files to load. */
export function previewPageUrl(build: PreviewBuild, specDir: string) {
  const doc = path.relative(build.root, specDir).split(path.sep).join("/");
  return `${PREVIEW_BUILD_PATH}previews.html?${new URLSearchParams({ doc })}`;
}

/** Runs one of the build's commands in its root, with its output on stderr so it stays out of the CLI's result. */
export function runPreviewCommand(
  build: PreviewBuild,
  command: string,
  outDir: string,
): ChildProcess {
  return spawn(command, {
    cwd: build.root,
    shell: true,
    // Its own process group, so `serve` can stop the bundler the shell starts along with the shell.
    detached: true,
    stdio: ["ignore", process.stderr, process.stderr],
    env: { ...process.env, PRODUCT_DOC_OUT: outDir },
  });
}

function runBuildOnce(
  build: PreviewBuild,
  command: string,
  outDir: string,
): Promise<{ code: number | undefined; output: string }> {
  const child = spawn(command, {
    cwd: build.root,
    shell: true,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PRODUCT_DOC_OUT: outDir },
  });
  let output = "";
  child.stdout?.on("data", (chunk: Buffer | string) => {
    output += String(chunk);
  });
  child.stderr?.on("data", (chunk: Buffer | string) => {
    output += String(chunk);
  });
  return new Promise((resolve) => {
    child.once("error", () => resolve({ code: undefined, output }));
    child.once("close", (exit) => resolve({ code: exit ?? undefined, output }));
  });
}

/** Runs `build` once; resolves to an error when it fails or writes no `previews.html`. */
export async function buildPreviews(
  build: PreviewBuild,
  outDir: string,
): Promise<Error | undefined> {
  let attempt = await runBuildOnce(build, build.config.build, outDir);
  // Vite 8 blocks concurrent builds while `serve` keeps its preview watcher open.
  if (
    attempt.code !== 0 &&
    !build.config.build.includes("--bypass-lock") &&
    attempt.output.includes("--bypass-lock")
  ) {
    attempt = await runBuildOnce(
      build,
      `${build.config.build} --bypass-lock`,
      outDir,
    );
  }
  if (attempt.output.length > 0) process.stderr.write(attempt.output);
  if (attempt.code !== 0)
    return new Error(
      `The preview build in ${build.file} failed${attempt.code === undefined ? "" : ` with exit code ${attempt.code}`}; its output is above.`,
    );
  const page = await fs
    .stat(path.join(outDir, "previews.html"))
    .catch(() => undefined);
  if (page === undefined)
    return new Error(
      `The preview build in ${build.file} finished without writing previews.html to $PRODUCT_DOC_OUT.`,
    );
  return undefined;
}

/** Reports the page's size to the viewer, which can't measure a sandboxed or cross-origin frame. */
const HTML_PREVIEW_SIZE_SCRIPT = `<script>(()=>{const r=document.documentElement;let l="";const s=()=>{const w=r.scrollWidth,h=Math.ceil(r.getBoundingClientRect().height),k=w+"x"+h;if(k===l)return;l=k;parent.postMessage({type:"preview-size",width:w,height:h},"*")};new ResizeObserver(s).observe(r);addEventListener("load",s);s()})()</script>`;

/** An HTML preview as `serve` and shared links send it: with the script that reports its size. */
export function withSizeScript(html: string) {
  return /<\/body>/i.test(html)
    ? html.replace(/<\/body>/i, `${HTML_PREVIEW_SIZE_SCRIPT}</body>`)
    : `${html}${HTML_PREVIEW_SIZE_SCRIPT}`;
}

/** Whether a preview file's source exports `name`, read without running it. */
export function exportsName(source: string, name: string) {
  const escaped = name.replace(/\$/g, "\\$");
  if (
    new RegExp(
      `export\\s+(?:const|let|var|function|class)\\s+${escaped}(?![\\w$])`,
    ).test(source)
  )
    return true;
  for (const list of source.matchAll(/export\s*\{([^}]*)\}/g))
    for (const item of list[1]!.split(",")) {
      const exported = item
        .trim()
        .split(/\s+as\s+/)
        .at(-1);
      if (exported === name) return true;
    }
  return false;
}

/**
 * Writes each ```tsx preview fence to its file in the spec's `inline-previews/` folder, so the preview build compiles it like a
 * preview file, and removes files of fences that changed or went away. Relative imports resolve from the spec's folder,
 * like the page's other paths, so each moves up one level; a fence without a default export gets an empty one.
 */
export async function writeInlinePreviews(
  specDir: string,
  documents: ViewerDocument[],
) {
  const inline = new Map(
    documents
      .flatMap((document) => collectFences(document.nodes))
      .flatMap((fence) =>
        fence.kind === "preview" && fence.inlineTsx !== undefined
          ? [[path.basename(fence.inlineTsx.file), fence.inlineTsx.source]]
          : [],
      ),
  );
  const dir = path.join(specDir, "inline-previews");
  const existing = await fs.readdir(dir).catch(() => []);
  for (const name of existing)
    if (name !== ".gitignore" && !inline.has(name))
      await fs.rm(path.join(dir, name), { force: true });
  if (inline.size === 0) {
    if (existing.length > 0) await fs.rm(dir, { recursive: true, force: true });
    return;
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, ".gitignore"), "*\n");
  for (const [name, source] of inline) {
    const moved = source.replace(
      /((?:from|import)\s*\(?\s*)(["'])(\.\.?\/)/g,
      "$1$2../$3",
    );
    const text = /export\s+default\b/.test(source)
      ? `${moved}\n`
      : `${moved}\n\nexport default {};\n`;
    const file = path.join(dir, name);
    // Rewriting an unchanged file would start another build.
    if ((await fs.readFile(file, "utf8").catch(() => undefined)) !== text)
      await fs.writeFile(file, text);
  }
}

/**
 * Checks the preview files a spec names, each beside the spec with the export its line names, then runs the
 * repo's preview build into `outDir`. Resolves to the build, or undefined when the spec names no preview files.
 */
export async function buildSpecPreviews(
  specDir: string,
  documents: ViewerDocument[],
  outDir: string,
): Promise<PreviewBuild | Error | undefined> {
  await writeInlinePreviews(specDir, documents);
  const lines = documents
    .flatMap((document) => collectFences(document.nodes))
    .flatMap((fence) =>
      fence.kind === "preview"
        ? fence.stories
        : fence.kind === "flow"
          ? fence.states.map((state) => state.story)
          : [],
    );
  const apps = new Set(lines.flatMap((line) => devAppOrigin(line) ?? []));
  if (apps.size > 1)
    return new Error(
      `a spec shows one running dev app, but its previews name ${[...apps].join(" and ")}. Use one port, or preview files for the other app`,
    );
  for (const line of lines.filter(isHtmlRef)) {
    const file = path.resolve(specDir, line);
    const found = await fs.stat(file).catch(() => undefined);
    if (
      found?.isFile() !== true ||
      !file.startsWith(path.resolve(specDir) + path.sep)
    )
      return new Error(
        `preview "${line}" names an HTML file that isn't in ${specDir}. Paths are relative to the spec's directory`,
      );
  }
  const refs = lines.flatMap((line) => {
    const ref = parsePreviewFileRef(line);
    return ref === undefined ? [] : [{ line, ...ref }];
  });
  if (refs.length === 0) return undefined;
  for (const { line, file, exportName } of refs) {
    const source = await fs
      .readFile(path.resolve(specDir, file), "utf8")
      .catch(() => undefined);
    if (source === undefined)
      return new Error(
        `preview "${line}" names ${file}, which isn't in ${specDir}. Paths are relative to the spec's directory`,
      );
    if (!exportsName(source, exportName))
      return new Error(
        `preview "${line}": ${file} has no export named ${exportName}`,
      );
  }
  const build = await findPreviewBuild(specDir);
  if (build instanceof Error) return build;
  if (build === undefined)
    return new Error(
      `preview "${refs[0]!.line}" names a preview file, which needs a preview build: add .productdoc/previews.json at the repo root. \`npx product-doc@latest guide previews\` shows how`,
    );
  const built = await buildPreviews(build, outDir);
  return built ?? build;
}

/** `validate`'s check of a spec's preview files: they exist, and the preview build runs without errors. */
export async function checkPreviewFiles(
  specDir: string,
  documents: ViewerDocument[],
): Promise<Error | undefined> {
  const outDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "product-doc-previews-"),
  );
  try {
    const built = await buildSpecPreviews(specDir, documents, outDir);
    return built instanceof Error ? built : undefined;
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
}

/** The running dev app a spec's previews show, such as `http://localhost:3000`, which `serve` passes through. */
export function specDevApp(documents: ViewerDocument[]) {
  for (const fence of documents.flatMap((document) =>
    collectFences(document.nodes),
  ))
    if (fence.kind === "preview")
      for (const line of fence.stories) {
        const origin = devAppOrigin(line);
        if (origin !== undefined) return origin;
      }
  return undefined;
}
