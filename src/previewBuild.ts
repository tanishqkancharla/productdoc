import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parsePreviewFileRef } from "./parseFence.js";
import { collectFences, type ViewerDocument } from "./parseViewer.js";

/** `.product-doc/previews.json`: commands that write a repo's preview files as static files, with a `previews.html` that renders them. */
export type PreviewBuildConfig = {
  /** Writes the static files to $PRODUCT_DOC_OUT, then exits. */
  build: string;
  /** The same, rebuilding on every change; `serve` runs it when it is set. */
  watch?: string;
};

export type PreviewBuild = {
  /** The directory holding `.product-doc/`; the commands run here. */
  root: string;
  file: string;
  config: PreviewBuildConfig;
};

/** Where `serve` hosts the build's files. */
export const PREVIEW_BUILD_PATH = "/__diffmap/previews/";

/** The nearest `.product-doc/previews.json` at or above `specDir`, or why it can't be read. */
export async function findPreviewBuild(
  specDir: string,
): Promise<PreviewBuild | Error | undefined> {
  let dir = path.resolve(specDir);
  for (;;) {
    const file = path.join(dir, ".product-doc", "previews.json");
    const text = await fs.readFile(file, "utf8").catch(() => undefined);
    if (text !== undefined) {
      const config = parsePreviewBuildConfig(text);
      return config instanceof Error
        ? new Error(`${file}: ${config.message}`)
        : { root: dir, file, config };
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
      'build is the command that writes the previews to $PRODUCT_DOC_OUT, such as "vite build --config .product-doc/vite.config.ts"',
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

/** Runs `build` once; resolves to an error when it fails or writes no `previews.html`. */
export async function buildPreviews(
  build: PreviewBuild,
  outDir: string,
): Promise<Error | undefined> {
  const child = runPreviewCommand(build, build.config.build, outDir);
  const code = await new Promise<number | undefined>((resolve) => {
    child.once("error", () => resolve(undefined));
    child.once("close", (exit) => resolve(exit ?? undefined));
  });
  if (code !== 0)
    return new Error(
      `The preview build in ${build.file} failed${code === undefined ? "" : ` with exit code ${code}`}; its output is above.`,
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
 * Checks the preview files a spec names, each beside the spec with the export its line names, then runs the
 * repo's preview build into `outDir`. Resolves to the build, or undefined when the spec names no preview files.
 */
export async function buildSpecPreviews(
  specDir: string,
  documents: ViewerDocument[],
  outDir: string,
): Promise<PreviewBuild | Error | undefined> {
  const refs = documents
    .flatMap((document) => collectFences(document.nodes))
    .flatMap((fence) =>
      fence.kind === "preview"
        ? fence.stories
        : fence.kind === "flow"
          ? fence.states.map((state) => state.story)
          : [],
    )
    .flatMap((line) => {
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
      `preview "${refs[0]!.line}" names a preview file, which needs a preview build: add .product-doc/previews.json at the repo root. \`npx product-doc@latest guide previews\` shows how`,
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
