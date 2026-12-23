import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  LIMITS,
  LINK_FILE,
  type BlobRef,
  type LinkFile,
  type Manifest,
} from "../cloud/protocol.js";
import { repositoryPin } from "../changes.js";
import { ProductdocShareError, ProductdocRequestError } from "../errors.js";
import { repositoryLocation } from "../git.js";
import { isLocalMedia, isVideoSource } from "../media.js";
import { devAppOrigin, isHtmlRef } from "../parseFence.js";
import { collectFences, collectMedia } from "../parseViewer.js";
import { fingerprint } from "../preview/protocol.js";
import { buildSpecPreviews, withSizeScript } from "../previewBuild.js";
import { parseSpec, readSpec } from "../readSpec.js";
import { readSnapshots } from "../share.js";
import { forgetToken, login, savedToken } from "./auth.js";
import { secretReason } from "./secrets.js";

type Blob = BlobRef & { bytes: Uint8Array; label: string };

type Log = (line: string) => void;

/**
 * Uploads a document folder to productdoc.dev as a new public link, and writes
 * the link into the folder's `.productdoc.json`.
 */
export async function shareDocument(input: {
  dir: string;
  workspaceRoot: string;
  origin: string;
  /** Files the person checked and wants shared despite the checks. */
  allow: string[];
  log: Log;
}) {
  const bundle = await bundleDocument(input);
  if (bundle instanceof Error) return bundle;
  const { manifest, blobs, sourceFiles, summary } = bundle;

  const token = await signedIn(input.origin, input.log);
  if (token instanceof Error) return token;
  input.log(`Uploading ${summary}`);
  let api = client(input.origin, token);
  let created = await api.post("/api/documents", { title: manifest.title });
  if (created instanceof ProductdocRequestError && created.status === 401) {
    // The saved sign-in ended on productdoc.dev; sign in again once.
    await forgetToken(input.origin);
    const fresh = await signedIn(input.origin, input.log);
    if (fresh instanceof Error) return fresh;
    api = client(input.origin, fresh);
    created = await api.post("/api/documents", { title: manifest.title });
  }
  if (created instanceof Error) return created;
  const { id } = created as { id: string };

  const missing = await api.post(`/api/documents/${id}/missing`, {
    hashes: blobs.map((blob) => blob.hash),
  });
  if (missing instanceof Error) return missing;
  const wanted = new Set((missing as { missing: string[] }).missing);
  for (const blob of blobs) {
    if (!wanted.has(blob.hash)) continue;
    const put = await api.put(
      `/api/documents/${id}/blobs/${blob.hash}`,
      blob.bytes,
      blob.type,
    );
    if (put instanceof Error) return put;
  }
  const version = await api.post(`/api/documents/${id}/versions`, {
    manifest,
  });
  if (version instanceof Error) return version;
  const { link } = version as { link: string };
  if (sourceFiles.length > 0)
    input.log(`Now public: ${sourceFiles.join(", ")}`);
  const linkFile: LinkFile = { id, link };
  await fs.writeFile(
    path.join(input.dir, LINK_FILE),
    `${JSON.stringify(linkFile, undefined, 2)}\n`,
  );
  return {
    id,
    link,
    publicSourceFiles: sourceFiles,
    pages: Object.keys(manifest.pages).length,
    media: Object.keys(manifest.media).length,
    bytes: blobs.reduce((sum, blob) => sum + blob.size, 0),
  };
}

/** Deletes the link in the folder's `.productdoc.json`, and the file. */
export async function stopSharing(input: {
  dir: string;
  origin: string;
  log: Log;
}) {
  const linkPath = path.join(input.dir, LINK_FILE);
  const text = await fs.readFile(linkPath, "utf8").catch(() => undefined);
  const linkFile = parseLinkFile(text);
  if (linkFile === undefined) {
    return new ProductdocShareError({
      reason: `${path.relative(process.cwd(), linkPath) || LINK_FILE} has no link, so this document isn't shared from this folder`,
      failureReason: "not_shared",
    });
  }
  const token = await signedIn(input.origin, input.log);
  if (token instanceof Error) return token;
  const stopped = await client(input.origin, token).delete(
    `/api/documents/${linkFile.id}`,
  );
  if (stopped instanceof Error) return stopped;
  await fs.rm(linkPath, { force: true });
  return { link: linkFile.link, stopped: true as const };
}

async function signedIn(origin: string, log: Log) {
  const token = await savedToken(origin);
  if (token !== undefined) return token;
  const result = await login({ origin, log });
  if (result instanceof Error) return result;
  const fresh = await savedToken(origin);
  return (
    fresh ??
    new ProductdocShareError({
      reason: "the sign-in didn't save a token",
      failureReason: "auth_failed",
    })
  );
}

/** Everything a reader needs, as hashed blobs, after the size and privacy checks. */
async function bundleDocument(input: {
  dir: string;
  workspaceRoot: string;
  allow: string[];
}) {
  const read = await readSpec(path.resolve(input.dir));
  if (read instanceof Error) return read;
  const pages = parseSpec(read);
  if (pages instanceof Error) return pages;
  const specDir = path.resolve(input.dir);
  const allowed = new Set(
    input.allow.map((file) =>
      path.relative(input.workspaceRoot, path.resolve(file)),
    ),
  );

  const blobs = new Map<string, Blob>();
  const add = (label: string, bytes: Uint8Array, type: string): BlobRef => {
    const hash = createHash("sha256").update(bytes).digest("hex");
    const ref = { hash, size: bytes.byteLength, type };
    if (!blobs.has(hash)) blobs.set(hash, { ...ref, bytes, label });
    return ref;
  };
  // Batch git checks per checkout, retaining the first privacy finding across
  // every uploaded version of a path (including the old side of a diff).
  const checked = new Map<string, Map<string, string | undefined>>();
  const check = (root: string, file: string, text?: string) => {
    const files = checked.get(root) ?? new Map<string, string | undefined>();
    checked.set(root, files);
    const absolute = path.resolve(root, file);
    files.set(
      absolute,
      files.get(absolute) ?? secretReason(path.relative(root, absolute), text),
    );
  };

  const manifest: Manifest = {
    title: read.spec.title,
    pages: {},
    media: {},
    changes: undefined,
    files: undefined,
  };
  // A shared link can't reach the author's machine, so a dev app's page moves into a preview file first.
  for (const page of pages)
    for (const fence of collectFences(page.document.nodes))
      if (fence.kind === "preview") {
        const url = fence.stories.find(
          (line) => devAppOrigin(line) !== undefined,
        );
        if (url !== undefined)
          return new ProductdocShareError({
            reason: `${page.file} previews ${url}, a dev app on this machine that a shared link can't reach. Nothing was uploaded. Replace the line with the same page on a hosted preview of the app, such as the branch's preview deployment, when the repo has one; otherwise write a preview file beside the spec that renders that page with fixed data and use its export. Check it with serve, then share again. \`npx product-doc@latest guide previews\` shows how`,
            failureReason: "dev_app_preview",
          });
      }
  for (const page of pages) {
    const bytes = await fs.readFile(page.path);
    manifest.pages[page.file] = add(page.file, bytes, "text/markdown");
    check(input.workspaceRoot, page.path, bytes.toString("utf8"));
    for (const src of collectMedia(page.document.nodes).filter(isLocalMedia)) {
      const name = src.replace(/^\.\//, "").split(/[?#]/)[0] ?? src;
      if (manifest.media[name] !== undefined) continue;
      const file = path.resolve(specDir, decodeURIComponent(name));
      const media = await fs.readFile(file).catch(() => undefined);
      if (media === undefined) {
        return new ProductdocShareError({
          reason: `${page.file} shows ${src}, which doesn't exist`,
          failureReason: "missing_media",
        });
      }
      manifest.media[name] = add(name, media, mediaType(name));
      check(input.workspaceRoot, file);
    }
  }

  const previews = await bundlePreviews(
    specDir,
    pages.map((page) => page.document),
    add,
  );
  if (previews instanceof Error) return previews;
  if (previews !== undefined) manifest.previews = previews;

  const snapshot = await readSnapshots(input.workspaceRoot, pages);
  if (snapshot instanceof Error) return snapshot;
  const sourceFiles = new Set(Object.keys(snapshot.files));
  for (const [file, text] of Object.entries(snapshot.files))
    check(input.workspaceRoot, file, text);
  for (const changes of snapshot.changes.values()) {
    const location = repositoryLocation(input.workspaceRoot, changes.rev);
    if (location instanceof Error) return location;
    const pin = repositoryPin(changes.rev);
    const checkSource = (file: string, text?: string) => {
      sourceFiles.add(pin ? `${pin.name}:${file}` : file);
      check(location.root, file, text);
    };
    for (const changed of changes.files) {
      if (changed.prevPath !== undefined || changed.contents?.old !== undefined)
        checkSource(changed.prevPath ?? changed.path, changed.contents?.old);
      checkSource(changed.path, changed.contents?.new);
    }
    for (const [file, text] of Object.entries(changes.sources ?? {}))
      checkSource(file, text);
  }
  if (snapshot.changes.size > 0) {
    manifest.changes = add(
      "diff snapshots",
      Buffer.from(JSON.stringify(Object.fromEntries(snapshot.changes))),
      "application/json",
    );
  }
  if (Object.keys(snapshot.files).length > 0) {
    manifest.files = add(
      "source files",
      Buffer.from(JSON.stringify(snapshot.files)),
      "application/json",
    );
  }

  for (const [root, files] of checked) {
    const ignored = await gitIgnored(root, [...files.keys()]);
    for (const [file, secret] of files) {
      const relative = path.relative(input.workspaceRoot, file);
      if (allowed.has(relative)) continue;
      const reason = ignored.has(file) ? "it's gitignored" : secret;
      if (reason !== undefined) {
        return new ProductdocShareError({
          reason: `${relative} would be shared, but ${reason}. Nothing was uploaded. Remove it from the document, or check it and share again with --allow ${relative}`,
          failureReason: "privacy_blocked",
        });
      }
    }
  }

  const all = [...blobs.values()];
  for (const blob of all) {
    if (blob.size > LIMITS.fileBytes) {
      return new ProductdocShareError({
        reason: `${blob.label} is ${megabytes(blob.size)}, over the ${megabytes(LIMITS.fileBytes)} limit for one file. Nothing was uploaded. Make it smaller and share again`,
        failureReason: "too_large",
      });
    }
  }
  const total = all.reduce((sum, blob) => sum + blob.size, 0);
  if (total > LIMITS.versionBytes) {
    return new ProductdocShareError({
      reason: `the document is ${megabytes(total)}, over the ${megabytes(LIMITS.versionBytes)} limit. Nothing was uploaded`,
      failureReason: "too_large",
    });
  }

  const images = Object.keys(manifest.media).filter(
    (name) => !isVideoSource(name),
  ).length;
  const recordings = Object.keys(manifest.media).length - images;
  const parts = [
    plural(Object.keys(manifest.pages).length, "page"),
    images > 0 ? plural(images, "screenshot") : undefined,
    previews === undefined ? undefined : "live previews",
    recordings > 0 ? plural(recordings, "recording") : undefined,
    snapshot.changes.size > 0
      ? `${plural(snapshot.changes.size, "commit")} of diffs`
      : undefined,
  ].filter((part) => part !== undefined);
  return {
    manifest,
    blobs: all,
    sourceFiles: [...sourceFiles].toSorted(),
    summary: `${listing(parts)} (${megabytes(total)})`,
  };
}

/**
 * The repo's preview build for this spec, as blobs: `share` runs `build` and uploads what it wrote.
 * Bundlers inline values such as Vite's `VITE_*` environment variables into the code, so the built
 * text gets the same secret check as the source files.
 */
async function bundlePreviews(
  specDir: string,
  documents: Parameters<typeof buildSpecPreviews>[1],
  add: (label: string, bytes: Uint8Array, type: string) => BlobRef,
) {
  const outDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "product-doc-previews-"),
  );
  try {
    const build = await buildSpecPreviews(specDir, documents, outDir);
    if (build instanceof Error) return build;
    // HTML previews ride along under html/ and inline-html/, beside the build, as `serve` shows them.
    for (const [name, bytes] of await htmlPreviewFiles(specDir, documents)) {
      await fs.mkdir(path.dirname(path.join(outDir, name)), {
        recursive: true,
      });
      await fs.writeFile(path.join(outDir, name), bytes);
    }
    const files: Record<string, BlobRef> = {};
    for (const entry of await fs.readdir(outDir, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile()) continue;
      const file = path.join(entry.parentPath, entry.name);
      const name = path.relative(outDir, file).split(path.sep).join("/");
      const bytes = await fs.readFile(file);
      if (/\.(?:html|m?js|css|json|map|svg|txt)$/i.test(name)) {
        const reason = secretReason(name, bytes.toString("utf8"));
        if (reason !== undefined)
          return new ProductdocShareError({
            reason: `the preview build's ${name} would be shared, but ${reason}. Nothing was uploaded. The build may inline an environment value, such as a VITE_ variable; keep it out of the preview build and share again`,
            failureReason: "privacy_blocked",
          });
      }
      files[name] = add(
        `preview build's ${name}`,
        bytes,
        "application/octet-stream",
      );
    }
    if (Object.keys(files).length === 0) return undefined;
    return {
      doc:
        build === undefined
          ? ""
          : path.relative(build.root, specDir).split(path.sep).join("/"),
      files,
    };
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
}

/**
 * The spec's HTML previews as a shared document serves them: each HTML file a preview block lists, under
 * `html/` by its path from the spec, with the files beside the spec it links, such as its images; and each
 * `html preview` fence as `inline-html/<fingerprint>.html`.
 */
async function htmlPreviewFiles(
  specDir: string,
  documents: Parameters<typeof buildSpecPreviews>[1],
) {
  const out = new Map<string, Buffer>();
  const fences = documents.flatMap((document) => collectFences(document.nodes));
  const root = path.resolve(specDir);
  const inside = (file: string) => file.startsWith(root + path.sep);
  const pending = fences.flatMap((fence) =>
    fence.kind === "preview" ? fence.stories.filter(isHtmlRef) : [],
  );
  const seen = new Set<string>();
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const file = path.resolve(root, next);
    if (seen.has(file) || !inside(file)) continue;
    seen.add(file);
    const bytes = await fs.readFile(file).catch(() => undefined);
    if (bytes === undefined) continue;
    const name = `html/${path.relative(root, file).split(path.sep).join("/")}`;
    if (!/\.html?$/i.test(file)) {
      out.set(name, bytes);
      continue;
    }
    const html = bytes.toString("utf8");
    out.set(name, Buffer.from(withSizeScript(html)));
    // Relative links only: a path with a scheme, or from the site's root, isn't a file beside the spec.
    for (const match of html.matchAll(
      /(?:\b(?:src|href)\s*=\s*["']|url\(\s*["']?)([^"')#?\s]+)/gi,
    )) {
      const link = match[1]!;
      if (/^(?:[a-z][\w+.-]*:|\/)/i.test(link)) continue;
      try {
        pending.push(
          path.relative(
            root,
            path.resolve(path.dirname(file), decodeURIComponent(link)),
          ),
        );
      } catch {
        // A malformed escape names no file.
      }
    }
  }
  for (const fence of fences)
    if (fence.kind === "preview" && fence.inlineHtml !== undefined)
      out.set(
        `inline-html/${fingerprint(fence.inlineHtml)}.html`,
        Buffer.from(withSizeScript(fence.inlineHtml)),
      );
  return out;
}

/** Which of these absolute paths git ignores. Outside a repository, none. */
async function gitIgnored(root: string, files: string[]) {
  if (files.length === 0) return new Set<string>();
  const result = await new Promise<string>((resolve) => {
    const child = execFile(
      "git",
      ["check-ignore", "--no-index", "--stdin", "-z"],
      { cwd: root, maxBuffer: 10_000_000 },
      (_error, stdout) => resolve(stdout),
    );
    child.stdin?.end(files.map((file) => `${file}\0`).join(""));
  });
  return new Set(
    result
      .split("\0")
      .filter(Boolean)
      .map((file) => path.resolve(root, file)),
  );
}

function client(origin: string, token: string) {
  const send = async (pathname: string, init: RequestInit) => {
    const response = await fetch(`${origin}${pathname}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...init.headers },
    }).catch(
      (cause: unknown) =>
        new ProductdocRequestError({
          reason: `${new URL(origin).host} can't be reached, so nothing was shared. Check the connection and share again`,
          cause,
        }),
    );
    if (response instanceof Error) return response;
    const body = (await response.json().catch(() => ({}))) as {
      error?: unknown;
    };
    if (!response.ok) {
      const error = new ProductdocRequestError({
        reason:
          typeof body.error === "string"
            ? body.error
            : `productdoc.dev answered ${String(response.status)}`,
      });
      error.status = response.status;
      return error;
    }
    return body as unknown;
  };
  const json = (method: string) => (pathname: string, body?: unknown) =>
    send(pathname, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return {
    post: json("POST"),
    delete: json("DELETE"),
    put: (pathname: string, bytes: Uint8Array, type: string) =>
      send(pathname, {
        method: "PUT",
        headers: { "Content-Type": type },
        body: bytes as Uint8Array<ArrayBuffer>,
      }),
  };
}

export function parseLinkFile(text: string | undefined) {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as Partial<LinkFile>;
    return typeof value.id === "string" && typeof value.link === "string"
      ? { id: value.id, link: value.link }
      : undefined;
  } catch {
    return undefined;
  }
}

const MEDIA_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  ogv: "video/ogg",
};

function mediaType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return MEDIA_TYPES[extension] ?? "application/octet-stream";
}

function megabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB`;
}

function plural(count: number, noun: string) {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`;
}

function listing(parts: string[]) {
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1) ?? ""}`;
}
