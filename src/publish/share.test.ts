import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { handleDocuments } from "../cloud/documents.js";
import type { Auth } from "../cloud/auth.js";
import type { Env } from "../cloud/env.js";
import { parseManifest, type Manifest } from "../cloud/protocol.js";
import { failureReason } from "../errors.js";
import { secretReason } from "./secrets.js";
import { shareDocument, stopSharing } from "./share.js";

const execFileAsync = promisify(execFile);

test("secretReason flags keys and credential files, and passes ordinary code", () => {
  assert.match(
    secretReason("src/a.ts", 'const key = "AKIAABCDEFGHIJKLMNOP";') ?? "",
    /AWS/,
  );
  assert.match(
    secretReason("src/a.ts", "-----BEGIN RSA PRIVATE KEY-----\nabc") ?? "",
    /private key/,
  );
  assert.match(
    secretReason("src/a.ts", 'password: "correct-horse-battery"') ?? "",
    /password/,
  );
  assert.match(secretReason(".env.local", "PORT=3000") ?? "", /name/);
  assert.equal(
    secretReason("src/a.ts", "export const port = 3000;\n"),
    undefined,
  );
  assert.equal(
    secretReason("src/a.ts", 'const password = input.password ?? "";'),
    undefined,
  );
});

test("parseManifest rejects paths outside the folder and malformed hashes", () => {
  const ref = { hash: "a".repeat(64), size: 3, type: "text/markdown" };
  const manifest = {
    title: "T",
    pages: { "README.md": ref },
    media: {},
  };
  assert.ok(parseManifest(manifest));
  assert.equal(
    parseManifest({ ...manifest, media: { "../secret.png": ref } }),
    undefined,
  );
  assert.equal(
    parseManifest({
      ...manifest,
      pages: { "README.md": { ...ref, hash: "nope" } },
    }),
    undefined,
  );
  assert.equal(parseManifest({ ...manifest, pages: {} }), undefined);
  const previews = { doc: "docs/demo", files: { "previews.html": ref } };
  assert.deepEqual(
    parseManifest({ ...manifest, previews })?.previews,
    previews,
  );
  assert.equal(
    parseManifest({ ...manifest, previews: { ...previews, files: {} } }),
    undefined,
  );
  assert.equal(
    parseManifest({
      ...manifest,
      previews: {
        ...previews,
        files: { "../x.js": ref, "previews.html": ref },
      },
    }),
    undefined,
  );
});

/** The parts of productdoc.dev's API that `share` calls, keeping everything in memory. */
async function fakeProductdoc() {
  const blobs = new Map<string, Buffer>();
  const manifests = new Map<string, Manifest>();
  const stopped = new Set<string>();
  const requests: string[] = [];
  let next = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const url = req.url ?? "";
      requests.push(`${req.method ?? ""} ${url}`);
      const send = (status: number, value: unknown) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(value));
      };
      if (req.headers.authorization !== "Bearer test-token")
        return send(401, { error: "Sign in first" });
      const parts = url.split("/").filter(Boolean);
      const id = parts[2];
      if (req.method === "POST" && url === "/api/documents") {
        next += 1;
        return send(201, { id: `doc${String(next).padStart(7, "0")}` });
      }
      if (req.method === "POST" && parts[3] === "missing") {
        const { hashes } = JSON.parse(body.toString()) as { hashes: string[] };
        return send(200, {
          missing: hashes.filter((hash) => !blobs.has(hash)),
        });
      }
      if (req.method === "PUT" && parts[3] === "blobs" && parts[4]) {
        const hash = createHash("sha256").update(body).digest("hex");
        if (hash !== parts[4]) return send(400, { error: "bad hash" });
        blobs.set(hash, body);
        return send(201, { hash });
      }
      if (req.method === "POST" && parts[3] === "versions" && id) {
        const { manifest } = JSON.parse(body.toString()) as {
          manifest: Manifest;
        };
        manifests.set(id, manifest);
        return send(201, { n: 1, link: `http://pd.test/d/${id}` });
      }
      if (req.method === "DELETE" && id) {
        stopped.add(id);
        return send(200, { stopped: true });
      }
      return send(404, { error: "Not found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("no port");
  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    blobs,
    manifests,
    stopped,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function specRepo() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-share-"));
  const spec = path.join(root, "docs", "demo");
  await fs.mkdir(spec, { recursive: true });
  await fs.mkdir(path.join(root, "src"));
  await fs.writeFile(
    path.join(spec, "README.md"),
    "# Demo\n\n![Shot](shot.png)\n\nSee [[src/config.ts]].\n",
  );
  await fs.writeFile(
    path.join(spec, "shot.png"),
    Buffer.from([137, 80, 78, 71]),
  );
  await fs.writeFile(
    path.join(root, "src", "config.ts"),
    "export const port = 3000;\n",
  );
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: root });
  await git("init", "-q");
  await git("add", "-A");
  await git(
    "-c",
    "user.email=t@t",
    "-c",
    "user.name=t",
    "commit",
    "-q",
    "-m",
    "init",
  );
  return { root, spec };
}

test("share uploads pages, media, and source files, then --stop deletes the link", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  const lines: string[] = [];
  const shared = await shareDocument({
    dir: spec,
    workspaceRoot: root,
    origin: api.origin,
    allow: [],
    log: (line) => lines.push(line),
  });
  assert.ok(!(shared instanceof Error), String(shared));
  assert.equal(shared.link, "http://pd.test/d/doc0000001");
  assert.deepEqual(shared.publicSourceFiles, ["src/config.ts"]);
  assert.ok(lines.includes("Now public: src/config.ts"));
  const manifest = api.manifests.get(shared.id);
  assert.deepEqual(Object.keys(manifest?.pages ?? {}), ["README.md"]);
  assert.deepEqual(Object.keys(manifest?.media ?? {}), ["shot.png"]);
  assert.ok(manifest?.files);
  const files = JSON.parse(
    api.blobs.get(manifest.files.hash)?.toString() ?? "{}",
  ) as Record<string, string>;
  assert.equal(files["src/config.ts"], "export const port = 3000;\n");
  assert.deepEqual(
    JSON.parse(await fs.readFile(path.join(spec, ".productdoc.json"), "utf8")),
    { id: shared.id, link: shared.link },
  );

  // Sharing again uploads nothing that's already there.
  const uploads = api.requests.filter((r) => r.startsWith("PUT")).length;
  const again = await shareDocument({
    dir: spec,
    workspaceRoot: root,
    origin: api.origin,
    allow: [],
    log: () => {},
  });
  assert.ok(!(again instanceof Error));
  assert.equal(api.requests.filter((r) => r.startsWith("PUT")).length, uploads);

  const stopped = await stopSharing({
    dir: spec,
    origin: api.origin,
    log: () => {},
  });
  assert.ok(!(stopped instanceof Error));
  assert.ok(api.stopped.has(again.id));
  await assert.rejects(fs.stat(path.join(spec, ".productdoc.json")));
});

test("share stops before uploading a key or a gitignored file, unless allowed", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  const share = (allow: string[]) =>
    shareDocument({
      dir: spec,
      workspaceRoot: root,
      origin: api.origin,
      allow,
      log: () => {},
    });

  await fs.writeFile(
    path.join(root, "src", "config.ts"),
    'export const token = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";\n',
  );
  const keyed = await share([]);
  assert.ok(keyed instanceof Error);
  assert.match(
    keyed.message,
    /src\/config\.ts .*GitHub token.*--allow src\/config\.ts/,
  );
  assert.deepEqual(api.requests, []);
  assert.ok(
    !((await share([path.join(root, "src", "config.ts")])) instanceof Error),
  );

  await fs.writeFile(
    path.join(root, "src", "config.ts"),
    "export const port = 3000;\n",
  );
  await fs.writeFile(path.join(root, ".gitignore"), "shot.png\n");
  const ignored = await share([]);
  assert.ok(ignored instanceof Error);
  assert.match(ignored.message, /docs\/demo\/shot\.png .*gitignored/);
});

test("share checks both diff sides and supporting files in their owning checkout", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  const other = (await specRepo()).root;
  const previous = process.env.PRODUCTDOC_REPO_api;
  process.env.PRODUCTDOC_REPO_api = path.relative(root, other);
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    if (previous === undefined) delete process.env.PRODUCTDOC_REPO_api;
    else process.env.PRODUCTDOC_REPO_api = previous;
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    for (const dir of [root, other])
      await fs.rm(dir, { recursive: true, force: true });
  });
  const git = (...args: string[]) => execFileAsync("git", args, { cwd: other });
  const commit = async () => {
    await git("add", "-A");
    await git(
      "-c",
      "user.email=t@t",
      "-c",
      "user.name=t",
      "commit",
      "-qm",
      "update",
    );
    return (await git("rev-parse", "HEAD")).stdout.trim();
  };
  const config = "src/config.ts";
  const helper = "src/helper.ts";
  const added = "src/new.ts";
  const key = 'const password = "correct-horse-battery";';
  await fs.writeFile(path.join(other, config), key);
  await fs.writeFile(path.join(other, helper), "support");
  const base = await commit();
  await fs.writeFile(path.join(other, config), "clean");
  await fs.writeFile(path.join(other, added), key);
  const head = await commit();
  const rev = `api@${base}..${head}`;
  await fs.writeFile(path.join(other, ".gitignore"), `${helper}\n`);
  await fs.appendFile(
    path.join(spec, "README.md"),
    `\n[[${rev}:${helper}]]\n\n\`\`\`changes\n${rev}\n\`\`\`\n`,
  );
  const allow = [path.join(root, config)];
  const share = () =>
    shareDocument({
      dir: spec,
      workspaceRoot: root,
      origin: api.origin,
      allow,
      log: () => {},
    });
  for (const file of [config, added, helper]) {
    const refused = await share();
    assert.ok(refused instanceof Error);
    assert.equal(failureReason(refused), "privacy_blocked");
    assert.match(refused.message, file === helper ? /gitignored/ : /password/);
    const absolute = path.join(other, file);
    assert.ok(
      refused.message.endsWith(`--allow ${path.relative(root, absolute)}`),
    );
    assert.deepEqual(api.requests, []);
    allow.push(absolute);
  }
  const shared = await share();
  assert.ok(!(shared instanceof Error), String(shared));
  assert.deepEqual(shared.publicSourceFiles, [
    `api:${config}`,
    `api:${helper}`,
    `api:${added}`,
    config,
  ]);
});

test("share uploads the preview build for live previews, but not one that inlines a key", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.appendFile(
    path.join(spec, "README.md"),
    "\n```preview\nButton.preview.tsx#Primary\n```\n",
  );
  await fs.writeFile(
    path.join(spec, "Button.preview.tsx"),
    "export default {};\nexport const Primary = {};\n",
  );
  await fs.mkdir(path.join(root, ".product-doc"));
  // The build writes its page and one bundle, whose text comes from BUNDLE.
  const build = `node -e 'const fs=require("fs"),p=require("path"),o=process.env.PRODUCT_DOC_OUT;fs.mkdirSync(p.join(o,"assets"));fs.writeFileSync(p.join(o,"previews.html"),"<p>page</p>");fs.writeFileSync(p.join(o,"assets","app.js"),process.env.BUNDLE)'`;
  await fs.writeFile(
    path.join(root, ".product-doc", "previews.json"),
    JSON.stringify({ build }),
  );
  const share = () =>
    shareDocument({
      dir: spec,
      workspaceRoot: root,
      origin: api.origin,
      allow: [],
      log: () => {},
    });

  process.env.BUNDLE = "export const port = 3000;";
  t.after(() => delete process.env.BUNDLE);
  const shared = await share();
  assert.ok(!(shared instanceof Error), String(shared));
  const previews = api.manifests.get(shared.id)?.previews;
  assert.equal(previews?.doc, "docs/demo");
  assert.deepEqual(Object.keys(previews?.files ?? {}).toSorted(), [
    "assets/app.js",
    "previews.html",
  ]);
  assert.equal(
    api.blobs.get(previews!.files["previews.html"]!.hash)?.toString(),
    "<p>page</p>",
  );

  const puts = api.requests.filter((r) => r.startsWith("PUT")).length;
  process.env.BUNDLE = `const key = "${"AKIA"}${"ABCDEFGHIJKLMNOP"}";`;
  const keyed = await share();
  assert.ok(keyed instanceof Error);
  assert.match(keyed.message, /assets\/app\.js .*AWS access key/);
  assert.equal(api.requests.filter((r) => r.startsWith("PUT")).length, puts);
});

test("share uploads HTML previews and the files they link, without a preview build", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.appendFile(
    path.join(spec, "README.md"),
    "\n```preview\nmedia/email.html\n```\n\n```html preview\n<p>Bye</p>\n```\n",
  );
  await fs.mkdir(path.join(spec, "media"));
  await fs.writeFile(
    path.join(spec, "media", "email.html"),
    '<body><img src="logo.svg"><a href="https://example.com/x.png">x</a><img src="../../../secret.png"></body>',
  );
  await fs.writeFile(path.join(spec, "media", "logo.svg"), "<svg/>");
  await fs.writeFile(path.join(root, "secret.png"), "outside");

  const shared = await shareDocument({
    dir: spec,
    workspaceRoot: root,
    origin: api.origin,
    allow: [],
    log: () => {},
  });
  assert.ok(!(shared instanceof Error), String(shared));
  const previews = api.manifests.get(shared.id)?.previews;
  assert.equal(previews?.doc, "");
  const { fingerprint } = await import("../preview/protocol.js");
  // Only files beside the spec go up: the image the email links, not a file outside the spec or another site's.
  assert.deepEqual(Object.keys(previews?.files ?? {}).toSorted(), [
    "html/media/email.html",
    "html/media/logo.svg",
    `inline-html/${fingerprint("<p>Bye</p>")}.html`,
  ]);
  assert.match(
    api.blobs.get(previews!.files["html/media/email.html"]!.hash)!.toString(),
    /preview-size[\s\S]*<\/body>/,
  );
});

test("share stops on a dev app's URL, which a shared link can't reach", async (t) => {
  const api = await fakeProductdoc();
  const { root, spec } = await specRepo();
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await api.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.appendFile(
    path.join(spec, "README.md"),
    "\n```preview\nhttps://example.com/pricing\nhttp://localhost:3000/settings\n```\n",
  );
  const shared = await shareDocument({
    dir: spec,
    workspaceRoot: root,
    origin: api.origin,
    allow: [],
    log: () => {},
  });
  assert.ok(shared instanceof Error);
  assert.equal(failureReason(shared), "dev_app_preview");
  assert.match(
    shared.message,
    /previews http:\/\/localhost:3000\/settings, a dev app .*hosted preview of the app.*otherwise write a preview file/,
  );
  assert.equal(api.requests.filter((r) => r.startsWith("PUT")).length, 0);
});

test("non-allowlisted account gets the beta access refusal with contact options and not_allowed reason", async (t) => {
  const { root, spec } = await specRepo();
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      void (async () => {
        const origin = `http://${req.headers.host ?? "127.0.0.1"}`;
        const url = new URL(req.url ?? "/", origin);
        const body = Buffer.concat(chunks);
        const request = new Request(url, {
          method: req.method,
          headers: req.headers as HeadersInit,
          body:
            req.method === "GET" || req.method === "HEAD" ? undefined : body,
        });
        const env = {
          DB: {
            prepare: () => ({
              bind: () => ({
                first: async () => JSON.parse("null") as unknown,
              }),
            }),
          },
        } as unknown as Env;
        const auth = {
          api: {
            getSession: async () => ({
              user: {
                id: "u1",
                email: "outside@example.com",
                emailVerified: true,
              },
            }),
          },
        } as unknown as Auth;
        const parts = url.pathname.split("/").filter(Boolean).slice(2);
        const response = await handleDocuments(
          { env, auth, request, origin },
          parts,
        );
        res.writeHead(response?.status ?? 404, {
          "Content-Type": "application/json",
        });
        res.end(response === undefined ? "{}" : await response.text());
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("no port");
  const origin = `http://127.0.0.1:${String(address.port)}`;
  process.env.PRODUCTDOC_TOKEN = "test-token";
  t.after(async () => {
    delete process.env.PRODUCTDOC_TOKEN;
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const refused = await shareDocument({
    dir: spec,
    workspaceRoot: root,
    origin,
    allow: [],
    log: () => {},
  });
  assert.ok(refused instanceof Error);
  assert.equal(failureReason(refused), "not_allowed");
  assert.equal(
    refused.message,
    "Sharing to productdoc.dev is in beta and isn't open to this account yet. To request access, comment on https://github.com/tanishqkancharla/productdoc/issues/63, DM @tanishqk on X, or email tanishqkancharla3@gmail.com.",
  );
});
