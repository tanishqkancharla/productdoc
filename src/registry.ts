import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as errore from "errore";
import { ProductdocRegistryError } from "./errors.js";

type RunningProductdoc = {
  pid: number;
  title: string;
  url: string;
  file: string;
};

const registryDirectory = path.join(
  os.tmpdir(),
  `productdoc-${os.userInfo().uid}`,
);

const legacyRegistryDirectory = path.join(
  os.tmpdir(),
  `diffmap-${os.userInfo().uid}`,
);

export async function registerRunningProductdoc(entry: RunningProductdoc) {
  const created = await fs
    .mkdir(registryDirectory, { recursive: true, mode: 0o700 })
    .catch(
      (cause) =>
        new ProductdocRegistryError({ reason: "create directory", cause }),
    );
  if (created instanceof Error) return created;

  const registryPath = path.join(registryDirectory, `${entry.pid}.json`);
  const written = await fs
    .writeFile(registryPath, JSON.stringify(entry), { mode: 0o600 })
    .catch(
      (cause) => new ProductdocRegistryError({ reason: "write entry", cause }),
    );
  if (written instanceof Error) return written;
  return registryPath;
}

export async function unregisterRunningProductdoc(registryPath: string) {
  return await fs
    .unlink(registryPath)
    .catch(
      (cause) => new ProductdocRegistryError({ reason: "remove entry", cause }),
    );
}

export async function listRunningProductdocs() {
  const sources = [
    { directory: registryDirectory, metaPath: "/__productdoc/meta" },
    { directory: legacyRegistryDirectory, metaPath: "/__diffmap/meta" },
  ] as const;

  const seenPids = new Set<number>();
  const runningEntries: RunningProductdoc[] = [];

  for (const source of sources) {
    const names = await fs.readdir(source.directory).catch((cause: unknown) => {
      if (isFileSystemError(cause) && cause.code === "ENOENT") return [];
      return new ProductdocRegistryError({ reason: "read directory", cause });
    });
    if (names instanceof Error) return names;

    const [entries, readErrors] = errore.partition(
      await Promise.all(
        names
          .filter((name) => name.endsWith(".json"))
          .map(async (name) => {
            const registryPath = path.join(source.directory, name);
            const entry = await readRegistryEntry(registryPath);
            if (entry instanceof Error) return entry;
            return { entry, registryPath };
          }),
      ),
    );
    const readError = readErrors.at(0);
    if (readError !== undefined) return readError;

    const [running, cleanupErrors] = errore.partition(
      await Promise.all(
        entries.map(async ({ entry, registryPath }) => {
          const reachable = await isRunning(entry, source.metaPath);
          if (reachable) return entry;

          const removed = await unregisterRunningProductdoc(registryPath);
          if (removed instanceof Error) return removed;
          return undefined;
        }),
      ),
    );
    const cleanupError = cleanupErrors.at(0);
    if (cleanupError !== undefined) return cleanupError;

    for (const entry of running) {
      if (entry === undefined || seenPids.has(entry.pid)) continue;
      seenPids.add(entry.pid);
      runningEntries.push(entry);
    }
  }

  return runningEntries;
}

async function readRegistryEntry(registryPath: string) {
  const source = await fs
    .readFile(registryPath, "utf8")
    .catch(
      (cause) => new ProductdocRegistryError({ reason: "read entry", cause }),
    );
  if (source instanceof Error) return source;
  return errore.try({
    // SAFETY: registerRunningProductdoc is the only writer for registry entries.
    try: () => JSON.parse(source) as RunningProductdoc,
    catch: (cause) =>
      new ProductdocRegistryError({ reason: "parse entry", cause }),
  });
}

async function isRunning(entry: RunningProductdoc, metaPath: string) {
  const response = await fetch(`${entry.url}${metaPath}`, {
    signal: AbortSignal.timeout(500),
  }).catch(
    (cause) => new ProductdocRegistryError({ reason: "reach server", cause }),
  );
  if (response instanceof Error) return false;
  if (!response.ok) return false;

  // SAFETY: productdoc serves this shape from its private metadata endpoint.
  const meta = await (
    response.json() as Promise<{
      pid: number;
      file: string;
    }>
  ).catch(
    (cause) => new ProductdocRegistryError({ reason: "read server", cause }),
  );
  if (meta instanceof Error) return false;
  return meta.pid === entry.pid && meta.file === entry.file;
}

function isFileSystemError(cause: unknown): cause is NodeJS.ErrnoException {
  return cause instanceof Error && "code" in cause;
}
