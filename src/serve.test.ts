import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { ProductdocServeError } from "./errors.js";
import { listRunningProductdocs } from "./registry.js";
import { createWebsiteServer } from "./website/server.js";
import {
  startServer,
  type ProductdocServer,
  type ViewerEvent,
} from "./serve.js";

const execFileAsync = promisify(execFile);
const srcDir = fileURLToPath(new URL(".", import.meta.url));
const packageRoot = path.resolve(srcDir, "..");
const cliPath = path.join(srcDir, "cli.ts");
const sampleSpec = path.join(packageRoot, "fixtures", "sample-spec");
const localUrlPattern = /http:\/\/127\.0\.0\.1:\d+/g;

test("website hosts keep Diffmap home and shared routes separate from Productdoc", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "website-hosts-"));
  await fs.mkdir(path.join(dir, "pages"));
  for (const [file, body] of Object.entries({
    "viewer.html": "Original Diffmap landing and shared viewer",
    "pages/index.html": "Productdoc homepage",
    "pages/index.md": "# Productdoc homepage",
    "pages/docs--install.html": "Install Productdoc",
    "llms.txt": "Productdoc agent discovery",
  })) {
    await fs.writeFile(path.join(dir, file), body);
  }
  const server = createWebsiteServer(dir);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = boundPort(server);
  const request = (
    host: string,
    pathname = "/",
    method = "GET",
    accept = "text/html",
  ) =>
    new Promise<{ status: number; body: string; location: string | undefined }>(
      (resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port,
            path: pathname,
            method,
            headers: { host, accept },
          },
          (res) => {
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk: string) => {
              body += chunk;
            });
            res.on("end", () =>
              resolve({
                status: res.statusCode!,
                body,
                location: res.headers.location,
              }),
            );
          },
        );
        req.on("error", reject);
        req.end();
      },
    );
  try {
    for (const host of ["diffmap.dev", "WWW.DIFFMAP.DEV:443"]) {
      for (const pathname of ["/", "/index.html"]) {
        const response = await request(host, pathname);
        assert.equal(response.status, 200);
        assert.equal(
          response.body,
          "Original Diffmap landing and shared viewer",
        );
        assert.equal(response.location, undefined);
      }
      for (const pathname of ["/index.md", "/docs/install", "/llms.txt"]) {
        const response = await request(host, pathname);
        assert.equal(response.status, 404);
        assert.doesNotMatch(response.body, /Productdoc/);
      }
      assert.equal((await request(host, "/", "HEAD")).body, "");
    }
    for (const host of ["productdoc.dev", "localhost", "diffmap.dev.example"]) {
      assert.equal((await request(host)).body, "Productdoc homepage");
      assert.equal(
        (await request(host, "/", "GET", "text/markdown")).body,
        "# Productdoc homepage",
      );
      assert.equal(
        (await request(host, "/docs/install")).body,
        "Install Productdoc",
      );
      assert.equal(
        (await request(host, "/llms.txt")).body,
        "Productdoc agent discovery",
      );
    }
    for (const host of ["diffmap.dev", "productdoc.dev"]) {
      for (const pathname of [
        "/g/example",
        "/owner/repo/pull/49/spec",
        "/owner/repo/commit/abc/spec",
      ]) {
        const response = await request(host, pathname);
        assert.equal(response.status, 200);
        assert.equal(
          response.body,
          "Original Diffmap landing and shared viewer",
        );
      }
    }
  } finally {
    await closeTcp(server);
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function httpUrlPort(url: string) {
  const parsed = new URL(url);
  assert.equal(parsed.hostname, "127.0.0.1");
  const port = Number(parsed.port);
  assert.ok(Number.isInteger(port) && port > 0);
  return port;
}

function assertStarted(
  started: Awaited<ReturnType<typeof startServer>>,
): ProductdocServer {
  assert.equal(
    started instanceof Error,
    false,
    started instanceof Error ? started.message : "",
  );
  if (started instanceof Error) throw started;
  return started;
}

async function occupyPort(port: number) {
  const server = net.createServer();
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => resolve());
    });
    return server;
  } catch {
    server.close();
    return undefined;
  }
}

async function listenEphemeral() {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  return server;
}

function boundPort(server: net.Server) {
  const address = server.address();
  assert.ok(address !== null && typeof address !== "string");
  return address.port;
}

async function closeTcp(server: net.Server | undefined) {
  if (server === undefined) return;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

async function fetchOk(url: string) {
  const response = await fetch(url, {
    headers: { accept: "text/markdown" },
  });
  assert.equal(response.ok, true);
  const body = await response.text();
  assert.match(body, /Spec fixture/);
}

async function waitForClosed(server: ProductdocServer, timeoutMs = 10_000) {
  await Promise.race([
    server.closed,
    delay(timeoutMs).then(() => {
      throw new Error(`server did not close: ${server.url}`);
    }),
  ]);
}

test(
  "startServer binds distinct free ports when 4177 is taken",
  { timeout: 90_000 },
  async () => {
    const occupied = await occupyPort(4177);
    try {
      const first = assertStarted(
        await startServer({
          filePath: sampleSpec,
          workspaceRoot: packageRoot,
        }),
      );
      const second = assertStarted(
        await startServer({
          filePath: sampleSpec,
          workspaceRoot: packageRoot,
        }),
      );
      try {
        const firstPort = httpUrlPort(first.url);
        const secondPort = httpUrlPort(second.url);
        assert.notEqual(firstPort, secondPort);
        assert.notEqual(firstPort, 4177);
        assert.notEqual(secondPort, 4177);
        await fetchOk(first.url);
        await fetchOk(second.url);
      } finally {
        await first.shutdown();
        await second.shutdown();
        await waitForClosed(first);
        await waitForClosed(second);
      }
    } finally {
      await closeTcp(occupied);
    }
  },
);

test(
  "startServer --port pins and fails when that port is taken",
  { timeout: 90_000 },
  async () => {
    const holder = await listenEphemeral();
    const port = boundPort(holder);

    const blocked = await startServer({
      filePath: sampleSpec,
      workspaceRoot: packageRoot,
      port,
    });
    assert.equal(blocked instanceof ProductdocServeError, true);
    if (!(blocked instanceof ProductdocServeError)) return;
    assert.match(blocked.message, /already in use/i);

    await closeTcp(holder);

    const pinned = assertStarted(
      await startServer({
        filePath: sampleSpec,
        workspaceRoot: packageRoot,
        port,
      }),
    );
    try {
      assert.equal(httpUrlPort(pinned.url), port);
      await fetchOk(pinned.url);
    } finally {
      await pinned.shutdown();
      await waitForClosed(pinned);
    }
  },
);

test(
  "startServer Close server still stops an ephemeral listener",
  { timeout: 90_000 },
  async () => {
    const started = assertStarted(
      await startServer({
        filePath: sampleSpec,
        workspaceRoot: packageRoot,
      }),
    );
    const response = await fetch(`${started.url}/__productdoc/shutdown`, {
      method: "POST",
    });
    assert.equal(response.ok, true);
    await waitForClosed(started);
    await assert.rejects(() => fetch(started.url));
  },
);

type SpawnedCli = {
  child: ChildProcess;
  output: () => string;
};

function spawnCli(args: string[]) {
  let stdout = "";
  let stderr = "";
  const child = spawn(process.execPath, ["--import", "tsx", cliPath, ...args], {
    cwd: packageRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  return {
    child,
    output: () => `${stdout}${stderr}`,
  };
}

function firstLocalUrl(text: string) {
  return text.match(localUrlPattern)?.[0];
}

async function waitForLocalUrl(spawned: SpawnedCli, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (spawned.child.exitCode !== null) {
      throw new Error(
        `cli exited ${spawned.child.exitCode} before listen:\n${spawned.output()}`,
      );
    }
    const url = firstLocalUrl(spawned.output());
    if (url !== undefined) return url;
    await delay(50);
  }
  throw new Error(`cli printed no listen url:\n${spawned.output()}`);
}

async function waitForExit(child: ChildProcess, timeoutMs = 15_000) {
  if (child.exitCode !== null) return;
  await Promise.race([
    new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
    }),
    delay(timeoutMs).then(() => {
      child.kill("SIGKILL");
      throw new Error("cli did not exit");
    }),
  ]);
}

async function stopCli(spawned: SpawnedCli, url: string) {
  const response = await fetch(`${url}/__productdoc/shutdown`, {
    method: "POST",
  }).catch(() => undefined);
  if (response === undefined || !response.ok) {
    spawned.child.kill("SIGTERM");
  }
  await waitForExit(spawned.child);
}

/** Two specs, each with the sample spec as its only page. */
async function withTempSpecs(
  run: (firstSpec: string, secondSpec: string) => Promise<void>,
) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diffmap-serve-"));
  const firstSpec = path.join(dir, "one");
  const secondSpec = path.join(dir, "two");
  const source = await fs.readFile(path.join(sampleSpec, "README.md"), "utf8");
  for (const spec of [firstSpec, secondSpec]) {
    await fs.mkdir(spec);
    await fs.writeFile(path.join(spec, "README.md"), source);
  }
  try {
    await run(firstSpec, secondSpec);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test(
  "diffmap serve prints a free port and list tracks both servers",
  { timeout: 90_000 },
  async () => {
    await withTempSpecs(async (firstSpec, secondSpec) => {
      const first = spawnCli(["serve", firstSpec]);
      const second = spawnCli([secondSpec]);
      try {
        const firstUrl = await waitForLocalUrl(first);
        const secondUrl = await waitForLocalUrl(second);
        assert.notEqual(firstUrl, secondUrl);
        await fetchOk(firstUrl);
        await fetchOk(secondUrl);
        assert.equal(
          first.output(),
          `Serving ${firstSpec} at ${firstUrl} (1 page)\nStop with Ctrl+C or Close server in the viewer.\n`,
        );

        const listed = await execFileAsync(
          process.execPath,
          ["--import", "tsx", cliPath, "list"],
          {
            cwd: packageRoot,
            timeout: 20_000,
            maxBuffer: 1_000_000,
          },
        );
        const listOutput = `${listed.stdout}${listed.stderr}`;
        assert.equal(listOutput.includes(firstUrl), true);
        assert.equal(listOutput.includes(secondUrl), true);

        await stopCli(first, firstUrl);
        await stopCli(second, secondUrl);
      } finally {
        first.child.kill("SIGTERM");
        second.child.kill("SIGTERM");
      }
    });
  },
);

test(
  "startServer serves media beside the spec, with ranges, and nothing outside it",
  { timeout: 30_000 },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diffmap-media-"));
    const workspace = path.join(dir, "workspace");
    await fs.mkdir(workspace);
    const clip = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
    await Promise.all([
      fs.writeFile(path.join(workspace, "README.md"), "# Media\n"),
      fs.writeFile(path.join(workspace, "clip.webm"), clip),
      fs.writeFile(path.join(workspace, ".env"), "SECRET=1\n"),
      fs.writeFile(path.join(dir, "outside.png"), "outside"),
    ]);
    const server = assertStarted(
      await startServer({
        filePath: workspace,
        workspaceRoot: workspace,
      }),
    );
    const media = (src: string) =>
      `${server.url}/__productdoc/media?${new URLSearchParams({ path: src })}`;
    try {
      const whole = await fetch(media("clip.webm"));
      assert.equal(whole.status, 200);
      assert.equal(whole.headers.get("content-type"), "video/webm");
      assert.deepEqual(Buffer.from(await whole.arrayBuffer()), clip);

      const ranged = await fetch(media("clip.webm"), {
        headers: { range: "bytes=990-" },
      });
      assert.equal(ranged.status, 206);
      assert.equal(ranged.headers.get("content-range"), "bytes 990-999/1000");
      assert.deepEqual(
        Buffer.from(await ranged.arrayBuffer()),
        clip.subarray(990),
      );

      assert.equal((await fetch(media(".env"))).status, 403);
      // Denied names match in any case, since macOS and Windows open .env for .ENV.
      assert.equal((await fetch(media(".ENV"))).status, 403);
      assert.equal((await fetch(media("../outside.png"))).status, 403);
      assert.equal((await fetch(media("missing.png"))).status, 404);

      const rawStatus = (requestPath: string, host?: string) =>
        new Promise<number | undefined>((resolve) => {
          http
            .get(
              server.url,
              {
                path: requestPath,
                headers: host === undefined ? {} : { host },
              },
              (res) => {
                res.resume();
                resolve(res.statusCode);
              },
            )
            .on("error", () => resolve(undefined));
        });
      assert.equal(
        await rawStatus("/__productdoc/meta", "attacker.example"),
        403,
      );
      // A path the URL parser rejects fails that request only.
      assert.equal(await rawStatus("//"), 500);
      assert.equal(await rawStatus("/__productdoc/meta"), 200);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

test(
  "startServer lets only the viewer's own scripts run",
  { timeout: 30_000 },
  async () => {
    const server = assertStarted(
      await startServer({ filePath: sampleSpec, workspaceRoot: packageRoot }),
    );
    try {
      const response = await fetch(server.url);
      const policy = response.headers.get("content-security-policy") ?? "";
      const nonce = /script-src 'nonce-([^']+)'/.exec(policy)?.[1];
      assert.ok(nonce !== undefined, policy);
      // A spec's `onerror` handler or `<script>` has no nonce, so it never runs.
      assert.doesNotMatch(policy, /unsafe-inline|'self'/);
      const page = await response.text();
      const tags = page.match(/<(script|link rel="modulepreload")[^>]*>/g);
      assert.ok(tags !== null && tags.length > 1);
      for (const tag of tags) assert.ok(tag.includes(`nonce="${nonce}"`), tag);
      // Any other response opened as a page, such as an SVG from the repo, runs no script at all.
      const media = await fetch(
        `${server.url}/__productdoc/media?path=../media/after.png`,
      );
      assert.equal(media.status, 200);
      assert.match(
        media.headers.get("content-security-policy") ?? "",
        /script-src 'none'/,
      );
    } finally {
      await server.shutdown();
      await waitForClosed(server);
    }
  },
);

test(
  "startServer preloads the exact page URL the viewer fetches",
  { timeout: 30_000 },
  async () => {
    const server = assertStarted(
      await startServer({ filePath: sampleSpec, workspaceRoot: packageRoot }),
    );
    try {
      const page = await (await fetch(`${server.url}/two%20words/`)).text();
      const preloads = [
        ...page.matchAll(/<link\s+rel="preload"\s+href="([^"]+)"/g),
      ].map((match) => match[1]);
      // main.tsx asks for `/__productdoc/document?${new URLSearchParams({ page })}` and `/__productdoc/spec`; another URL is a second download.
      assert.deepEqual(preloads, [
        "/__productdoc/document?page=two+words",
        "/__productdoc/spec",
      ]);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
    }
  },
);

test(
  "startServer passes on only known viewer events posted as JSON",
  { timeout: 30_000 },
  async () => {
    const events: ViewerEvent[] = [];
    const server = assertStarted(
      await startServer({
        filePath: sampleSpec,
        workspaceRoot: packageRoot,
        onViewerEvent: (event) => events.push(event),
      }),
    );
    try {
      const post = (contentType: string, body: string) =>
        fetch(`${server.url}/__productdoc/telemetry`, {
          method: "POST",
          headers: { "content-type": contentType },
          body,
        });
      const json = (value: unknown) =>
        post("application/json", JSON.stringify(value));
      // Unlisted properties are dropped, so the page cannot send anything from the spec.
      await json({ event: "comment_added", target: "lines", body: "secret" });
      await json({ event: "code_copied" });
      // A cross-site form can post text/plain without a CORS preflight, so it must not count.
      await post("text/plain", JSON.stringify({ event: "code_copied" }));
      await json({ event: "/etc/passwd" });
      await json({ event: "comment_added", target: "/etc/passwd" });
      await json({ event: "comment_added" });
      await json({ event: "toString" });
      await post("application/json", "null");
      assert.deepEqual(events, [
        { event: "comment_added", target: "lines" },
        { event: "code_copied" },
      ]);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
    }
  },
);

test(
  "startServer tells the page to reload when its page changes",
  { timeout: 30_000 },
  async () => {
    await withTempSpecs(async (spec) => {
      const file = path.join(spec, "README.md");
      const server = assertStarted(
        await startServer({ filePath: spec, workspaceRoot: packageRoot }),
      );
      const socket = new WebSocket(
        `${server.url.replace("http", "ws")}/__productdoc/events`,
      );
      try {
        await new Promise((resolve, reject) => {
          socket.addEventListener("open", resolve, { once: true });
          socket.addEventListener("error", reject, { once: true });
        });
        // A browser sends Origin, so the page must carry the token the server put in its HTML.
        const upgrade = (query: string) =>
          new Promise<number | undefined>((resolve) => {
            http
              .get(`${server.url}/__productdoc/events${query}`, {
                headers: {
                  connection: "Upgrade",
                  upgrade: "websocket",
                  origin: "https://attacker.example",
                  "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
                  "sec-websocket-version": "13",
                },
              })
              .on("upgrade", (res, upgraded) => {
                upgraded.destroy();
                resolve(res.statusCode);
              })
              .on("error", () => resolve(undefined));
          });
        const page = await (await fetch(server.url)).text();
        const token = /name="productdoc-reload-token" content="([^"]+)"/.exec(
          page,
        )?.[1];
        assert.ok(token !== undefined);
        // A page compares this with its own token to tell a dropped socket from a restarted server.
        const meta = (await (
          await fetch(`${server.url}/__productdoc/meta`)
        ).json()) as { reloadToken?: string };
        assert.equal(meta.reloadToken, token);
        assert.equal(await upgrade(""), undefined);
        assert.equal(await upgrade(`?token=${token}`), 101);
        const message = new Promise<unknown>((resolve) => {
          socket.addEventListener("message", (event) => resolve(event.data), {
            once: true,
          });
        });
        // Save the way many editors do: write a new file and rename it over the page.
        // The title stays, so only this page's tabs reload, not every page's.
        await fs.writeFile(`${file}.tmp`, "# Spec fixture\n\nEdited spec\n");
        await fs.rename(`${file}.tmp`, file);
        assert.equal(await message, path.basename(file));
        const document = (await (
          await fetch(`${server.url}/__productdoc/document`)
        ).json()) as { viewerDocument?: unknown };
        assert.match(JSON.stringify(document.viewerDocument), /Edited spec/);
      } finally {
        socket.close();
        await server.shutdown();
        await waitForClosed(server);
      }
    });
  },
);

test(
  "startServer pings the reload socket so idle proxies keep it open",
  { timeout: 30_000 },
  async () => {
    await withTempSpecs(async (spec) => {
      const server = assertStarted(
        await startServer({
          filePath: spec,
          workspaceRoot: packageRoot,
          pingIntervalMs: 50,
        }),
      );
      try {
        const frame = await new Promise<Buffer>((resolve, reject) => {
          http
            .get(`${server.url}/__productdoc/events`, {
              headers: {
                connection: "Upgrade",
                upgrade: "websocket",
                "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
                "sec-websocket-version": "13",
              },
            })
            .on("upgrade", (_res, upgraded) => {
              upgraded.once("data", (data: Buffer) => {
                upgraded.destroy();
                resolve(data);
              });
            })
            .on("error", reject);
        });
        assert.deepEqual([...frame.subarray(0, 2)], [0x89, 0x00]);
      } finally {
        await server.shutdown();
        await waitForClosed(server);
      }
    });
  },
);

test(
  "startServer serves each page of a spec and names what changed",
  { timeout: 30_000 },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diffmap-spec-"));
    await Promise.all([
      fs.writeFile(path.join(dir, "README.md"), "# Sessions\n"),
      fs.writeFile(path.join(dir, "10-cleanup.md"), "# Phase 10: Cleanup\n"),
      fs.writeFile(path.join(dir, "2-write.md"), "# Phase 2: Write\n"),
    ]);
    const server = assertStarted(
      await startServer({ filePath: dir, workspaceRoot: packageRoot }),
    );
    const socket = new WebSocket(
      `${server.url.replace("http", "ws")}/__productdoc/events`,
    );
    const nextMessage = () =>
      new Promise<unknown>((resolve) => {
        socket.addEventListener("message", (event) => resolve(event.data), {
          once: true,
        });
      });
    try {
      await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
      });
      const spec = (await (
        await fetch(`${server.url}/__productdoc/spec`)
      ).json()) as { title: string; pages: { slug: string }[] };
      assert.equal(spec.title, "Sessions");
      assert.deepEqual(
        spec.pages.map((page) => page.slug),
        ["", "write", "cleanup"],
      );
      const page = (await (
        await fetch(`${server.url}/__productdoc/document?page=cleanup`)
      ).json()) as { page: { file: string }; viewerDocument: unknown };
      assert.equal(page.page.file, "10-cleanup.md");
      assert.match(JSON.stringify(page.viewerDocument), /Phase 10: Cleanup/);
      const markdown = await fetch(`${server.url}/write`, {
        headers: { accept: "text/markdown" },
      });
      assert.equal(await markdown.text(), "# Phase 2: Write\n");
      // The HTML page tells an agent where that Markdown is.
      const html = await fetch(`${server.url}/write`);
      assert.equal(
        html.headers.get("link"),
        '</write>; rel="alternate"; type="text/markdown"',
      );
      assert.match(
        await html.text(),
        /<link rel="alternate" type="text\/markdown" href="\/write" \/>/,
      );
      const missing = await fetch(`${server.url}/nope`, {
        headers: { accept: "text/markdown" },
      });
      assert.equal(missing.status, 404);

      // An edit inside one page names that page, so only its tabs reload.
      let message = nextMessage();
      await fs.writeFile(
        path.join(dir, "2-write.md"),
        "# Phase 2: Write\n\nMore.\n",
      );
      assert.equal(await message, "2-write.md");
      // A new page or a new title changes the page list, which every tab shows.
      message = nextMessage();
      await fs.writeFile(path.join(dir, "3-read.md"), "# Phase 3: Read\n");
      assert.equal(await message, "pages");
      message = nextMessage();
      await fs.writeFile(path.join(dir, "2-write.md"), "# Phase 2: Writes\n");
      assert.equal(await message, "pages");
    } finally {
      socket.close();
      await server.shutdown();
      await waitForClosed(server);
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

test(
  "startServer runs the repo's preview build and hosts its page for the spec",
  { timeout: 30_000 },
  async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "preview-build-"));
    const specDir = path.join(root, ".diffmap", "specs", "buttons");
    await fs.mkdir(specDir, { recursive: true });
    await fs.writeFile(path.join(specDir, "README.md"), "# Buttons\n");
    await fs.mkdir(path.join(root, ".product-doc"));
    const writePage = `require("fs").writeFileSync(require("path").join(process.env.PRODUCT_DOC_OUT, "previews.html"), "<p>built from " + process.cwd() + "</p>")`;
    await fs.writeFile(
      path.join(root, ".product-doc", "previews.json"),
      JSON.stringify({ build: `node -e '${writePage}'` }),
    );
    const server = assertStarted(
      await startServer({ filePath: specDir, workspaceRoot: root }),
    );
    try {
      const config = (await (
        await fetch(`${server.url}/__productdoc/config`)
      ).json()) as { config: { previews?: { local?: string } } };
      assert.equal(
        config.config.previews?.local,
        "/__productdoc/previews/previews.html?doc=.diffmap%2Fspecs%2Fbuttons",
      );
      let page: Response | undefined;
      for (let attempt = 0; attempt < 100; attempt++) {
        page = await fetch(`${server.url}/__productdoc/previews/previews.html`);
        if (page.status === 200) break;
        await delay(100);
      }
      assert.equal(page?.status, 200);
      assert.equal(
        await page?.text(),
        `<p>built from ${await fs.realpath(root)}</p>`,
      );
      // The page runs the repo's code, and only the viewer on this origin may frame it.
      assert.equal(
        page?.headers.get("content-security-policy"),
        "frame-ancestors 'self'",
      );
      const escaped = await fetch(
        `${server.url}/__productdoc/previews/%2e%2e%2f%2e%2e%2fREADME.md`,
      );
      assert.equal(escaped.status, 404);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
      await fs.rm(root, { recursive: true, force: true });
    }
  },
);

test(
  "preview build prefers .productdoc/previews.json over legacy .product-doc/previews.json and rejects invalid new config",
  { timeout: 15_000 },
  async () => {
    const { findPreviewBuild } = await import("./previewBuild.js");
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "preview-compat-"));
    try {
      const specDir = path.join(root, ".productdoc", "specs", "buttons");
      await fs.mkdir(specDir, { recursive: true });
      const legacyFile = path.join(root, ".product-doc", "previews.json");
      await fs.mkdir(path.dirname(legacyFile), { recursive: true });
      await fs.writeFile(legacyFile, JSON.stringify({ build: "echo legacy" }));
      const legacyFound = await findPreviewBuild(specDir);
      assert.ok(legacyFound !== undefined && !(legacyFound instanceof Error));
      assert.equal(legacyFound.file, legacyFile);

      const newFile = path.join(root, ".productdoc", "previews.json");
      await fs.writeFile(newFile, JSON.stringify({ build: "echo new" }));
      const newFound = await findPreviewBuild(specDir);
      assert.ok(newFound !== undefined && !(newFound instanceof Error));
      assert.equal(newFound.file, newFile);
      assert.equal(newFound.config.build, "echo new");

      // Invalid .productdoc/previews.json must report an error rather than falling back to .product-doc/previews.json.
      await fs.writeFile(newFile, JSON.stringify({ build: "" }));
      const invalid = await findPreviewBuild(specDir);
      assert.ok(invalid instanceof Error);
      assert.match(invalid.message, /\.productdoc\/previews\.json/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  },
);

function previewSourcesPage(label: string) {
  return [
    "# Email",
    "",
    "```preview",
    "media/email.html",
    "```",
    "",
    "```html preview [Unsubscribed]",
    "<p>You're unsubscribed</p>",
    "```",
    "",
    "```tsx preview",
    'import { Button } from "./media/Button";',
    `export const Delete = { render: () => <Button>${label}</Button> };`,
    "```",
    "",
  ].join("\n");
}

test(
  "startServer shows HTML previews in a sandbox and writes tsx preview fences for the preview build",
  { timeout: 30_000 },
  async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "preview-sources-"));
    const specDir = path.join(root, ".diffmap", "specs", "email");
    await fs.mkdir(path.join(specDir, "media"), { recursive: true });
    await fs.writeFile(path.join(root, "secret.html"), "<p>outside</p>");
    await fs.writeFile(
      path.join(specDir, "media", "email.html"),
      "<html><body><p>Saved</p></body></html>",
    );
    await fs.writeFile(
      path.join(specDir, "README.md"),
      previewSourcesPage("Delete"),
    );
    await fs.mkdir(path.join(root, ".product-doc"));
    const writePage = `require("fs").writeFileSync(require("path").join(process.env.PRODUCT_DOC_OUT, "previews.html"), "")`;
    await fs.writeFile(
      path.join(root, ".product-doc", "previews.json"),
      JSON.stringify({ build: `node -e '${writePage}'` }),
    );
    const server = assertStarted(
      await startServer({ filePath: specDir, workspaceRoot: root }),
    );
    try {
      const file = await fetch(
        `${server.url}/__productdoc/html/media/email.html`,
      );
      assert.equal(file.status, 200);
      // The page's HTML runs without the viewer's origin, and reports its height so the frame fits it.
      assert.match(
        file.headers.get("content-security-policy") ?? "",
        /^sandbox allow-scripts allow-forms;/,
      );
      const html = await file.text();
      assert.match(html, /<p>Saved<\/p>/);
      assert.match(html, /preview-size[\s\S]*<\/body>/);
      const escaped = await fetch(
        `${server.url}/__productdoc/html/%2e%2e%2f%2e%2e%2f%2e%2e%2fsecret.html`,
      );
      assert.equal(escaped.status, 404);

      const { fingerprint } = await import("./preview/protocol.js");
      const inline = await fetch(
        `${server.url}/__productdoc/inline-html?hash=${fingerprint("<p>You're unsubscribed</p>")}`,
      );
      assert.equal(inline.status, 200);
      assert.match(await inline.text(), /You're unsubscribed/);
      const unknown = await fetch(
        `${server.url}/__productdoc/inline-html?hash=00000000`,
      );
      assert.equal(unknown.status, 404);

      // The fence becomes a preview file the build's usual glob finds; its imports still resolve from the spec's folder.
      const generated = path.join(specDir, "inline-previews");
      const [first] = (await fs.readdir(generated)).filter((name) =>
        name.endsWith(".preview.tsx"),
      );
      const source = await fs.readFile(path.join(generated, first!), "utf8");
      assert.match(source, /from "\.\.\/\.\/media\/Button"/);
      assert.match(source, /export default \{\};/);

      // Editing the fence replaces its file, so the old one doesn't linger in the build.
      await fs.writeFile(
        path.join(specDir, "README.md"),
        previewSourcesPage("Delete all"),
      );
      let files: string[] = [];
      for (let attempt = 0; attempt < 100; attempt++) {
        files = (await fs.readdir(generated)).filter((name) =>
          name.endsWith(".preview.tsx"),
        );
        if (files.length === 1 && files[0] !== first) break;
        await delay(100);
      }
      assert.equal(files.length, 1);
      assert.notEqual(files[0], first);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
      await fs.rm(root, { recursive: true, force: true });
    }
  },
);

test(
  "startServer passes a URL preview's running dev app through its own address",
  { timeout: 30_000 },
  async () => {
    const app = http.createServer((req, res) => {
      res.writeHead(200, {
        "content-type": "text/plain",
        "x-frame-options": "DENY",
        "content-security-policy": "frame-ancestors 'none'; img-src 'self'",
      });
      res.end(`app ${req.url} for ${req.headers.host}`);
    });
    await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
    const appPort = (app.address() as net.AddressInfo).port;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "url-preview-"));
    await fs.writeFile(
      path.join(dir, "README.md"),
      `# App\n\n\`\`\`preview\nhttp://127.0.0.1:${appPort}/settings\n\`\`\`\n`,
    );
    const server = assertStarted(
      await startServer({ filePath: dir, workspaceRoot: dir }),
    );
    try {
      // The frame's page and its files come from the app, addressed as the app, without the headers that forbid framing.
      const framed = await fetch(`${server.url}/settings?tab=1`, {
        headers: { "sec-fetch-dest": "iframe" },
      });
      assert.equal(
        await framed.text(),
        `app /settings?tab=1 for 127.0.0.1:${appPort}`,
      );
      assert.ok(!framed.headers.has("x-frame-options"));
      assert.equal(
        framed.headers.get("content-security-policy"),
        "img-src 'self'",
      );
      const script = await fetch(`${server.url}/src/main.js`, {
        headers: { "sec-fetch-dest": "script" },
      });
      assert.match(await script.text(), /^app \/src\/main\.js/);
      // The same path opened in a tab is the doc, and the viewer's own routes stay its own.
      const tab = await fetch(`${server.url}/settings`, {
        headers: { "sec-fetch-dest": "document" },
      });
      assert.doesNotMatch(await tab.text(), /^app /);
      const config = await fetch(`${server.url}/__productdoc/config`, {
        headers: { "sec-fetch-dest": "empty" },
      });
      assert.doesNotMatch(await config.text(), /^app /);
      // Open pre-migration tabs poll /__diffmap/meta; it must return viewer JSON, never proxy to the dev app.
      const legacyMeta = await fetch(`${server.url}/__diffmap/meta`, {
        headers: { "sec-fetch-dest": "empty" },
      });
      assert.equal(legacyMeta.status, 200);
      const legacyBody = (await legacyMeta.json()) as {
        pid: number;
        reloadToken: string;
      };
      assert.equal(legacyBody.pid, process.pid);
      assert.ok(legacyBody.reloadToken.length > 0);
    } finally {
      await server.shutdown();
      await waitForClosed(server);
      await new Promise((resolve) => app.close(resolve));
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

test("listRunningProductdocs discovers legacy diffmap registry entries and cleans up dead ones", async () => {
  const legacyDir = path.join(os.tmpdir(), `diffmap-${os.userInfo().uid}`);
  await fs.mkdir(legacyDir, { recursive: true, mode: 0o700 });
  const fakePid = 999_999_001;
  const deadPid = 999_999_002;
  const fakeFile = "/tmp/legacy-spec";
  const legacyServer = http.createServer((req, res) => {
    if (req.url === "/__diffmap/meta") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          title: "Legacy Server",
          file: fakeFile,
          pid: fakePid,
          reloadToken: "old-token",
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) =>
    legacyServer.listen(0, "127.0.0.1", resolve),
  );
  const port = (legacyServer.address() as net.AddressInfo).port;
  const livePath = path.join(legacyDir, `${fakePid}.json`);
  const deadPath = path.join(legacyDir, `${deadPid}.json`);
  await fs.writeFile(
    livePath,
    JSON.stringify({
      pid: fakePid,
      title: "Legacy Server",
      url: `http://127.0.0.1:${port}`,
      file: fakeFile,
    }),
  );
  await fs.writeFile(
    deadPath,
    JSON.stringify({
      pid: deadPid,
      title: "Dead Legacy Server",
      url: "http://127.0.0.1:1",
      file: "/tmp/dead-legacy",
    }),
  );
  try {
    const running = await listRunningProductdocs();
    assert.ok(!(running instanceof Error), String(running));
    assert.ok(
      running.some((entry) => entry.pid === fakePid && entry.file === fakeFile),
    );
    await assert.rejects(fs.access(deadPath));
  } finally {
    await fs.rm(livePath, { force: true });
    await fs.rm(deadPath, { force: true });
    await new Promise((resolve) => legacyServer.close(resolve));
  }
});

test("named checkouts expose only the document's pinned changes, including supporting files in shared snapshots", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-repos-"));
  const previous = process.env.PRODUCTDOC_REPO_api;
  t.after(async () => {
    if (previous === undefined) delete process.env.PRODUCTDOC_REPO_api;
    else process.env.PRODUCTDOC_REPO_api = previous;
    await fs.rm(root, { recursive: true, force: true });
  });
  const main = path.join(root, "main");
  const api = path.join(root, "api");
  const git = async (cwd: string, ...args: string[]) =>
    (
      await execFileAsync(
        "git",
        ["-c", "user.name=Test", "-c", "user.email=test@example.org", ...args],
        { cwd },
      )
    ).stdout.trim();
  for (const dir of [main, api]) {
    await fs.mkdir(dir);
    await git(dir, "init", "-q");
    await fs.writeFile(path.join(dir, "same.txt"), path.basename(dir));
    await fs.writeFile(path.join(dir, "helper.txt"), "helper");
    await git(dir, "add", ".");
    await git(dir, "commit", "-qm", "base");
  }
  const base = await git(api, "rev-parse", "HEAD");
  const local = await git(main, "rev-parse", "HEAD");
  await fs.writeFile(path.join(api, "same.txt"), "changed");
  await git(api, "commit", "-qam", "update");
  const head = await git(api, "rev-parse", "HEAD");
  await fs.writeFile(path.join(api, "same.txt"), "uncommitted");
  const rev = `api@${base}..${head}`;
  await fs.writeFile(
    path.join(main, "README.md"),
    `# Review\n\n[[${local}:same.txt#L1]] and [[${rev}:same.txt#L1]] and [[${rev}:helper.txt#L1]]\n\n\`\`\`changes\n${rev}\nsame.txt\n\`\`\`\n`,
  );
  const opts = { workspaceRoot: main, filePath: main };
  delete process.env.PRODUCTDOC_REPO_api;
  assert.match(String(await startServer(opts)), /PRODUCTDOC_REPO_api/);
  process.env.PRODUCTDOC_REPO_api = "../api";
  const server = assertStarted(await startServer(opts));
  t.after(() => server.shutdown());
  const load = (pin: string) =>
    fetch(
      `${server.url}/__productdoc/changes?${new URLSearchParams({ rev: pin })}`,
    );
  const response = await load(rev);
  assert.equal(response.status, 200);
  const { readSnapshots } = await import("./share.js");
  const shared = await readSnapshots(
    main,
    server.documents.map((document) => ({ document })),
  );
  if (shared instanceof Error) throw shared;
  const snapshot = shared.changes.get(rev);
  assert.deepEqual(
    await response.json(),
    JSON.parse(JSON.stringify({ changes: snapshot })),
  );
  assert.equal(snapshot?.files[0]?.contents?.new, "changed");
  assert.equal(snapshot?.sources?.["helper.txt"], "helper");
  assert.equal(
    shared.changes.get(local)?.files.find((f) => f.path === "same.txt")
      ?.contents?.new,
    "main",
  );
  for (const other of [
    `api@${base}`,
    "api@working",
    `../api@${head}`,
    `other@${head}`,
  ])
    assert.equal((await load(other)).status, 400);
  const query = new URLSearchParams({ rev, path: "helper.txt" });
  assert.equal(
    (await fetch(`${server.url}/__productdoc/source?${query}`)).status,
    400,
  );
});
