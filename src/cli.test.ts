import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import type { Auth } from "./cloud/auth.js";
import { handleDocuments } from "./cloud/documents.js";
import type { Env } from "./cloud/env.js";

const execFileAsync = promisify(execFile);
const srcDir = fileURLToPath(new URL(".", import.meta.url));
const packageRoot = path.resolve(srcDir, "..");
const cliPath = path.join(srcDir, "cli.ts");
// The published entry point: compiled JavaScript run by plain Node, with no TypeScript loader.
const binPath = path.join(packageRoot, "bin.js");

async function runCli(args: string[]) {
  try {
    const result = await execFileAsync(process.execPath, [binPath, ...args], {
      cwd: packageRoot,
      timeout: 20_000,
      maxBuffer: 1_000_000,
    });
    return { exitCode: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (cause) {
    if (typeof cause !== "object" || !cause) throw cause;
    const exitCode =
      "code" in cause && typeof cause.code === "number"
        ? cause.code
        : undefined;
    const stdout =
      "stdout" in cause && typeof cause.stdout === "string" ? cause.stdout : "";
    const stderr =
      "stderr" in cause && typeof cause.stderr === "string" ? cause.stderr : "";
    return { exitCode, stdout, stderr };
  }
}

test(
  "CLI telemetry attributes products and viewer actions without repository data",
  { timeout: 60_000 },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diffmap-telemetry-"));
    const env: NodeJS.ProcessEnv = { ...process.env, XDG_CONFIG_HOME: dir };
    for (const key of [
      "DO_NOT_TRACK",
      "PRODUCTDOC_TELEMETRY",
      "DIFFMAP_TELEMETRY",
      "PRODUCTDOC_DEV",
      "DIFFMAP_DEV",
      "CI",
      "DIFFMAP_PRODUCT",
    ])
      delete env[key];
    // Intercept every HTTPS request before loading the real CLI: no event can reach PostHog.
    const preload = `data:text/javascript,${encodeURIComponent(`
    import https from "node:https";
    import { EventEmitter } from "node:events";
    https.request = () => {
      const request = new EventEmitter();
      request.end = body => {
        process.stderr.write("TELEMETRY:" + body + "\\n");
        queueMicrotask(() => request.emit("close"));
      };
      return request;
    };
  `)}`;
    type Event = {
      event: string;
      distinct_id: string;
      properties: Record<string, unknown>;
    };
    const eventsFrom = (stderr: string): Event[] =>
      stderr
        .split("\n")
        .filter((line) => line.startsWith("TELEMETRY:"))
        .map((line) => JSON.parse(line.slice("TELEMETRY:".length)) as Event);
    const command = async (extra: NodeJS.ProcessEnv = {}) => {
      const result = await execFileAsync(
        process.execPath,
        ["--import", preload, binPath, "guide"],
        {
          env: { ...env, ...extra },
          timeout: 10_000,
        },
      );
      return { events: eventsFrom(result.stderr), stderr: result.stderr };
    };
    try {
      const first = await command();
      const [ordinary] = first.events;
      assert.ok(ordinary);
      assert.equal(ordinary.event, "command_run");
      assert.equal(ordinary.properties.command, "guide");
      assert.equal(ordinary.properties.product, "product-docs");
      assert.equal(ordinary.properties.surface, "cli");
      assert.match(first.stderr, /Set PRODUCTDOC_TELEMETRY=0 to turn it off/);
      assert.equal(
        (
          await fs.readFile(
            path.join(dir, "productdoc", "telemetry-id"),
            "utf8",
          )
        ).trim(),
        ordinary.distinct_id,
      );
      await assert.rejects(fs.stat(path.join(dir, "diffmap", "telemetry-id")));

      // Existing installations with ~/.config/diffmap/telemetry-id keep that ID.
      const legacyDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "productdoc-legacy-id-"),
      );
      try {
        const legacyId = "11111111-2222-4333-8444-555555555555";
        await fs.mkdir(path.join(legacyDir, "diffmap"), { recursive: true });
        await fs.writeFile(
          path.join(legacyDir, "diffmap", "telemetry-id"),
          `${legacyId}\n`,
        );
        const legacyRun = await command({ XDG_CONFIG_HOME: legacyDir });
        assert.equal(legacyRun.events[0]?.distinct_id, legacyId);
        assert.doesNotMatch(legacyRun.stderr, /sends anonymous usage data/);
      } finally {
        await fs.rm(legacyDir, { recursive: true, force: true });
      }

      const [product] = (await command({ DIFFMAP_PRODUCT: "diffmap" })).events;
      assert.ok(product);
      assert.equal(product.properties.product, "product-docs");
      assert.equal(product.properties.surface, "cli");
      assert.equal(product.distinct_id, ordinary.distinct_id);
      const [invalid] = (
        await command({
          DIFFMAP_PRODUCT: "/private/repository-secret",
        })
      ).events;
      assert.equal(invalid?.properties.product, "product-docs");
      assert.ok(!JSON.stringify(invalid).includes("repository-secret"));
      for (const optOut of [
        { DO_NOT_TRACK: "1" },
        { PRODUCTDOC_TELEMETRY: "0" },
        { PRODUCTDOC_TELEMETRY: "false" },
        { DIFFMAP_TELEMETRY: "0" },
        { DIFFMAP_TELEMETRY: "false" },
        { PRODUCTDOC_TELEMETRY: "1", DIFFMAP_TELEMETRY: "0" },
        { PRODUCTDOC_TELEMETRY: "0", DIFFMAP_TELEMETRY: "1" },
        { PRODUCTDOC_DEV: "1" },
        { DIFFMAP_DEV: "1" },
        { CI: "true" },
      ])
        assert.deepEqual(
          (await command({ ...optOut, DIFFMAP_PRODUCT: "product-docs" }))
            .events,
          [],
        );

      await fs.writeFile(
        path.join(dir, "README.md"),
        "# Private document title\n",
      );
      const server = spawn(
        process.execPath,
        ["--import", preload, binPath, "serve", dir, "--format", "jsonl"],
        {
          timeout: 20_000,
          env,
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      const exited = once(server, "exit");
      let stderr = "";
      server.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });
      try {
        const url = await new Promise<string>((resolve, reject) => {
          let stdout = "";
          server.stdout.on("data", (chunk) => {
            stdout += String(chunk);
            const match = /"url"\s*:\s*"([^"]+)"/.exec(stdout);
            if (match?.[1]) resolve(match[1]);
          });
          server.once("error", reject);
          server.once("exit", () => reject(new Error(stderr)));
        });
        for (const event of [
          { event: "viewer_opened" },
          { event: "viewer_opened" },
          {
            event: "comment_added",
            target: "lines",
            product: "diffmap",
            surface: "cli",
            text: "private-comment",
          },
          { event: "viewer_engaged", trigger: "scroll" },
          { event: "viewer_error", kind: "document", reason: "line_past_end" },
          // A reason off the list is dropped, so free text never reaches PostHog.
          { event: "viewer_error", kind: "changes", reason: "/private/path" },
        ]) {
          const response = await fetch(`${url}/__productdoc/telemetry`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(event),
          });
          assert.equal(response.status, 204);
        }
        await fetch(`${url}/__productdoc/shutdown`, { method: "POST" });
        const [code] = await exited;
        assert.equal(code, 0, stderr);
        const events = eventsFrom(stderr);
        assert.deepEqual(
          events.map((event) => [event.event, event.properties.surface]),
          [
            ["command_run", "cli"],
            ["serve_result", "cli"],
            ["viewer_opened", "viewer"],
            ["comment_added", "viewer"],
            ["viewer_engaged", "viewer"],
            ["viewer_error", "viewer"],
          ],
        );
        const runId = events[0]?.properties.run_id;
        assert.match(String(runId), /^[0-9a-f-]{36}$/);
        assert.notEqual(runId, ordinary.properties.run_id);
        for (const event of events) {
          assert.equal(event.properties.product, "product-docs");
          assert.equal(event.distinct_id, ordinary.distinct_id);
          assert.equal(event.properties.run_id, runId);
        }
        assert.equal(
          events.find((event) => event.event === "viewer_error")?.properties
            .reason,
          "line_past_end",
        );
        assert.equal(
          events.find((event) => event.event === "comment_added")?.properties
            .target,
          "lines",
        );
        assert.equal(
          events.find((event) => event.event === "viewer_engaged")?.properties
            .trigger,
          "scroll",
        );
        const serialized = JSON.stringify(events);
        for (const secret of [
          dir,
          "Private document title",
          "private-comment",
          "repository-secret",
          "/private/path",
        ])
          assert.ok(!serialized.includes(secret), serialized);
      } finally {
        if (server.exitCode === null && server.signalCode === null)
          server.kill("SIGTERM");
        await exited;
      }

      // A page error keeps its own reason even though the spec wraps it.
      await fs.writeFile(
        path.join(dir, "README.md"),
        "# Private document title\n\nSee [[private/file.ts#L5-L2]].\n",
      );
      const failed = await execFileAsync(
        process.execPath,
        ["--import", preload, binPath, "serve", dir],
        { env, timeout: 10_000 },
      ).catch((cause: { stderr: string }) => cause);
      const failedEvents = eventsFrom(failed.stderr);
      assert.deepEqual(
        failedEvents.map((event) => event.event),
        ["command_run", "serve_result"],
      );
      assert.equal(
        failedEvents[0]?.properties.run_id,
        failedEvents[1]?.properties.run_id,
      );
      assert.deepEqual(
        {
          ok: failedEvents[1]?.properties.ok,
          error: failedEvents[1]?.properties.error,
          reason: failedEvents[1]?.properties.reason,
        },
        { ok: false, error: "ProductdocSpecError", reason: "line_range" },
      );
      const failedSerialized = JSON.stringify(failedEvents);
      for (const secret of [dir, "private/file.ts", "Private document title"])
        assert.ok(!failedSerialized.includes(secret), failedSerialized);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

test("product-doc --version matches package.json", async () => {
  const pkg = JSON.parse(
    await fs.readFile(path.join(packageRoot, "package.json"), "utf8"),
  ) as { version: string };
  const source = await fs.readFile(cliPath, "utf8");
  assert.doesNotMatch(source, /version:\s*["'`]\d+\.\d+\.\d+/);
  const result = await runCli(["--version"]);
  assert.equal(result.exitCode, 0, result.stderr);
  const printed = `${result.stdout}${result.stderr}`.trim();
  assert.equal(printed, pkg.version);
});

test("product-doc help exposes the successor identity", async () => {
  const result = await runCli(["--help"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /product-doc/);
  assert.match(result.stdout, /Explain systems, plan work, and review changes/);
  const update = await runCli(["update", "--help"]);
  assert.equal(update.exitCode, 0, update.stderr);
  assert.match(update.stdout, /latest product-doc on npm/);
  assert.doesNotMatch(update.stdout, /@tanishqkancharla\/diffmap/);
});

test("product-doc excludes generated skills and MCP but keeps completions", async () => {
  const help = await runCli(["--help"]);
  assert.equal(help.exitCode, 0, help.stderr);
  assert.doesNotMatch(help.stdout, /\bskills?\b|\bmcp\b/);
  for (const command of [
    "guide",
    "list",
    "serve",
    "share",
    "update",
    "validate",
    "completions",
  ]) {
    assert.match(help.stdout, new RegExp(`^  ${command}\\s`, "m"));
    const result = await runCli([command, "--help"]);
    assert.equal(result.exitCode, 0, result.stderr);
  }
  for (const command of ["skills", "skill"]) {
    for (const args of [[], ["--help"], ["add"], ["list"], ["ls"]]) {
      const result = await runCli([command, ...args]);
      // Unknown names remain eligible for the root's <file> shorthand.
      assert.equal(
        result.exitCode,
        args.includes("--help") ? 0 : 1,
        result.stdout + result.stderr,
      );
      assert.doesNotMatch(
        result.stdout + result.stderr,
        /Syncing|skills synced|Sync skill files|List skills/,
      );
    }
  }
  for (const shell of ["bash", "fish", "zsh", "nushell"]) {
    const completions = await execFileAsync(
      process.execPath,
      [binPath, "product-doc", ""],
      {
        cwd: packageRoot,
        env: { ...process.env, COMPLETE: shell, _COMPLETE_INDEX: "1" },
        timeout: 20_000,
      },
    );
    assert.doesNotMatch(completions.stdout, /\bskills?\b|\bmcp\b/);
    assert.match(completions.stdout, /validate/);
    assert.match(completions.stdout, /completions/);
  }
  for (const args of [
    ["mcp"],
    ["mcp", "--help"],
    ["mcp", "add"],
    ["--json", "mcp", "add"],
    ["mcp", "doctor"],
    ["--mcp"],
    ["guide", "--mcp"],
    ["--mcp", "--help"],
  ]) {
    const result = await runCli(args);
    assert.equal(result.exitCode, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /MCP is not supported/);
  }
  const typo = await runCli(["mc"]);
  assert.equal(typo.exitCode, 1);
  assert.doesNotMatch(typo.stdout + typo.stderr, /\bmcp\b/);
  for (const flag of ["--llms", "--llms-full"]) {
    const manifest = await runCli([flag, "--json"]);
    assert.equal(manifest.exitCode, 0, manifest.stderr);
    assert.deepEqual(
      JSON.parse(manifest.stdout).commands.map(
        (entry: { name: string }) => entry.name,
      ),
      [
        "guide",
        "list",
        "login",
        "logout",
        "serve",
        "share",
        "update",
        "validate",
      ],
    );
  }
  const schema = await runCli(["validate", "--schema", "--json"]);
  assert.equal(schema.exitCode, 0, schema.stderr);
  assert.deepEqual(JSON.parse(schema.stdout).args.required, ["file"]);
  const count = await runCli(["guide", "--token-count"]);
  assert.equal(count.exitCode, 0, count.stderr);
  assert.ok(Number(count.stdout) > 0);
});

test("product-doc guide prints guide.md, and each topic it names", async () => {
  const guide = await fs.readFile(path.join(packageRoot, "guide.md"), "utf8");
  const result = await runCli(["guide"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.equal(result.stdout.trim(), guide.trim());
  for (const topic of [
    "services",
    "callstack",
    "mermaid",
    "code",
    "previews",
    "ui",
  ]) {
    const part = await fs.readFile(
      path.join(packageRoot, "guide", `${topic}.md`),
      "utf8",
    );
    assert.match(guide, new RegExp(`npx product-doc@latest guide ${topic}\\b`));
    const printed = await runCli(["guide", topic]);
    assert.equal(printed.exitCode, 0, printed.stderr);
    assert.equal(printed.stdout.trim(), part.trim());
  }
});

test("product-doc validate checks specs without starting a server", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "diffmap-validate-"));
  const cover = path.join(dir, "README.md");
  try {
    await fs.writeFile(
      cover,
      "```ts\nsave(record);\nsave(record);\n// [!note L2 save] Second line.\n```\n",
    );
    const valid = await runCli(["validate", dir, "--json"]);
    assert.equal(valid.exitCode, 0, valid.stderr);
    assert.deepEqual(JSON.parse(valid.stdout), {
      file: dir,
      valid: true,
      pages: ["README.md"],
    });
    const filtered = await runCli([
      "validate",
      dir,
      "--json",
      "--filter-output",
      "pages",
    ]);
    assert.equal(filtered.exitCode, 0, filtered.stderr);
    assert.deepEqual(JSON.parse(filtered.stdout), { pages: ["README.md"] });
    for (const [source, message] of [
      [
        "```ts\nsave(record);\n// [!note L2 save] Out of range.\n```\n",
        /outside the 1-line code fence/,
      ],
      ["```mermaid\nflwochart TD\n A --> B\n```\n", /Invalid mermaid header/],
      [
        '```services\nservice API\nstep "Send"\n  API -> Auth: hi\n```\n',
        /Unknown service Auth/,
      ],
    ] as const) {
      await fs.writeFile(cover, source);
      const invalid = await runCli(["validate", dir]);
      assert.equal(invalid.exitCode, 1, invalid.stdout + invalid.stderr);
      assert.match(invalid.stdout + invalid.stderr, message);
      // Every error names the page it came from.
      assert.match(invalid.stdout + invalid.stderr, /README\.md/);
    }

    // A spec is a directory; a Markdown file alone is not one.
    const file = await runCli(["validate", cover]);
    assert.equal(file.exitCode, 1);
    assert.match(file.stdout + file.stderr, /a spec is a directory/);
    await fs.unlink(cover);
    const noCover = await runCli(["validate", dir, "--json"]);
    assert.equal(noCover.exitCode, 1);
    assert.equal(JSON.parse(noCover.stdout).code, "PRODUCTDOC");
    assert.match(noCover.stdout + noCover.stderr, /no README\.md/);

    // Every page parses, and a failure names its page.
    await fs.writeFile(cover, "# Spec\n");
    await fs.writeFile(path.join(dir, "10-last.md"), "# Last\n");
    await fs.writeFile(
      path.join(dir, "2-broken.md"),
      "```mermaid\nflwochart TD\n A --> B\n```\n",
    );
    const broken = await runCli(["validate", dir]);
    assert.equal(broken.exitCode, 1);
    assert.match(broken.stdout + broken.stderr, /2-broken\.md/);
    await fs.writeFile(path.join(dir, "2-broken.md"), "# Fixed\n");
    const pages = await runCli(["validate", dir, "--json"]);
    assert.equal(pages.exitCode, 0, pages.stderr);
    assert.deepEqual(JSON.parse(pages.stdout).pages, [
      "README.md",
      "2-broken.md",
      "10-last.md",
    ]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test(
  "CLI share prints the server refusal verbatim and reports anonymous share_result outcomes",
  { timeout: 60_000 },
  async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "productdoc-share-cli-"),
    );
    const spec = path.join(dir, "spec");
    await fs.mkdir(spec, { recursive: true });
    await fs.writeFile(
      path.join(spec, "README.md"),
      "# Secret spec title\n\n![Shot](shot.png)\n",
    );
    await fs.writeFile(
      path.join(spec, "shot.png"),
      Buffer.from([137, 80, 78, 71]),
    );

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      XDG_CONFIG_HOME: dir,
      PRODUCTDOC_TOKEN: "test-token-secret",
    };
    for (const key of [
      "DO_NOT_TRACK",
      "PRODUCTDOC_TELEMETRY",
      "DIFFMAP_TELEMETRY",
      "PRODUCTDOC_DEV",
      "DIFFMAP_DEV",
      "CI",
      "DIFFMAP_PRODUCT",
    ])
      delete env[key];

    const preload = `data:text/javascript,${encodeURIComponent(`
    import https from "node:https";
    import { EventEmitter } from "node:events";
    https.request = () => {
      const request = new EventEmitter();
      request.end = body => {
        process.stderr.write("TELEMETRY:" + body + "\\n");
        queueMicrotask(() => request.emit("close"));
      };
      return request;
    };
  `)}`;
    type Event = {
      event: string;
      properties: Record<string, unknown>;
    };
    const eventsFrom = (stderr: string): Event[] =>
      stderr
        .split("\n")
        .filter((line) => line.startsWith("TELEMETRY:"))
        .map((line) => JSON.parse(line.slice("TELEMETRY:".length)) as Event);

    let mode: "refuse" | "allow" = "refuse";
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        void (async () => {
          const origin = `http://${req.headers.host ?? "127.0.0.1"}`;
          const url = new URL(req.url ?? "/", origin);
          if (mode === "refuse") {
            const request = new Request(url, {
              method: req.method,
              headers: req.headers as HeadersInit,
              body:
                req.method === "GET" || req.method === "HEAD"
                  ? undefined
                  : Buffer.concat(chunks),
            });
            const cloudEnv = {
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
                    email: "private-user@example.com",
                    emailVerified: true,
                  },
                }),
              },
            } as unknown as Auth;
            const response = await handleDocuments(
              { env: cloudEnv, auth, request, origin },
              url.pathname.split("/").filter(Boolean).slice(2),
            );
            res.writeHead(response?.status ?? 404, {
              "Content-Type": "application/json",
            });
            res.end(response === undefined ? "{}" : await response.text());
            return;
          }
          const send = (status: number, value: unknown) => {
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(value));
          };
          const parts = url.pathname.split("/").filter(Boolean);
          if (req.method === "POST" && url.pathname === "/api/documents")
            return send(201, { id: "doc0000001" });
          if (req.method === "POST" && parts[3] === "missing")
            return send(200, { missing: [] });
          if (req.method === "POST" && parts[3] === "versions")
            return send(201, { n: 1, link: `${origin}/d/doc0000001` });
          if (req.method === "DELETE" && parts[2] === "doc0000001")
            return send(200, { stopped: true });
          return send(404, { error: "Not found" });
        })();
      });
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (address === null || typeof address === "string")
      throw new Error("no port");
    const origin = `http://127.0.0.1:${String(address.port)}`;

    const runShare = async (args: string[]) => {
      try {
        const result = await execFileAsync(
          process.execPath,
          ["--import", preload, binPath, "share", ...args],
          {
            cwd: dir,
            env: { ...env, PRODUCTDOC_ORIGIN: origin },
            timeout: 15_000,
          },
        );
        return {
          exitCode: 0,
          stdout: result.stdout,
          stderr: result.stderr,
          events: eventsFrom(result.stderr),
        };
      } catch (cause) {
        const err = cause as {
          code?: number;
          stdout?: string;
          stderr?: string;
        };
        const stderr = err.stderr ?? "";
        return {
          exitCode: err.code,
          stdout: err.stdout ?? "",
          stderr,
          events: eventsFrom(stderr),
        };
      }
    };

    try {
      // 1. Refused account: CLI prints the Worker's beta message verbatim and logs not_allowed.
      const refused = await runShare([spec]);
      assert.equal(refused.exitCode, 1);
      assert.match(
        refused.stdout + refused.stderr,
        /Sharing to productdoc\.dev is in beta and isn't open to this account yet\. To request access, comment on https:\/\/github\.com\/tanishqkancharla\/productdoc\/issues\/63, DM @tanishqk on X, or email tanishqkancharla3@gmail\.com\./,
      );
      assert.deepEqual(
        refused.events.map((event) => event.event),
        ["command_run", "share_result"],
      );
      assert.equal(
        refused.events[0]?.properties.run_id,
        refused.events[1]?.properties.run_id,
      );
      assert.deepEqual(
        {
          operation: refused.events[1]?.properties.operation,
          ok: refused.events[1]?.properties.ok,
          error: refused.events[1]?.properties.error,
          reason: refused.events[1]?.properties.reason,
        },
        {
          operation: "share",
          ok: false,
          error: "ProductdocRequestError",
          reason: "not_allowed",
        },
      );
      const refusedSerialized = JSON.stringify(refused.events);
      for (const secret of [
        dir,
        "Secret spec title",
        "test-token-secret",
        "private-user@example.com",
        "issues/63",
      ])
        assert.ok(!refusedSerialized.includes(secret), refusedSerialized);

      // 2. Stopping an unshared folder reports operation: "stop" and reason: "not_shared".
      const notShared = await runShare([spec, "--stop"]);
      assert.equal(notShared.exitCode, 1);
      assert.deepEqual(
        {
          operation: notShared.events[1]?.properties.operation,
          ok: notShared.events[1]?.properties.ok,
          error: notShared.events[1]?.properties.error,
          reason: notShared.events[1]?.properties.reason,
        },
        {
          operation: "stop",
          ok: false,
          error: "ProductdocShareError",
          reason: "not_shared",
        },
      );

      // 3. Successful share reports counts only (no link, ID, title, or paths).
      mode = "allow";
      const shared = await runShare([spec]);
      assert.equal(shared.exitCode, 0, shared.stderr);
      assert.deepEqual(
        {
          operation: shared.events[1]?.properties.operation,
          ok: shared.events[1]?.properties.ok,
          pages: shared.events[1]?.properties.pages,
          media: shared.events[1]?.properties.media,
        },
        {
          operation: "share",
          ok: true,
          pages: 1,
          media: 1,
        },
      );
      const sharedSerialized = JSON.stringify(shared.events);
      for (const secret of [dir, "Secret spec title", "doc0000001", origin])
        assert.ok(!sharedSerialized.includes(secret), sharedSerialized);

      // 4. Successful stop reports operation: "stop", ok: true.
      const stopped = await runShare([spec, "--stop"]);
      assert.equal(stopped.exitCode, 0, stopped.stderr);
      assert.deepEqual(
        {
          operation: stopped.events[1]?.properties.operation,
          ok: stopped.events[1]?.properties.ok,
          pages: stopped.events[1]?.properties.pages,
        },
        {
          operation: "stop",
          ok: true,
          pages: undefined,
        },
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

async function readRealFileTree(root: string): Promise<Map<string, Buffer>> {
  const rootStat = await fs.lstat(root);
  assert.equal(
    rootStat.isSymbolicLink(),
    false,
    `${root} must be a real directory, not a symlink`,
  );
  const files = new Map<string, Buffer>();
  async function walk(dir: string) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const stat = await fs.lstat(full);
      assert.equal(
        stat.isSymbolicLink(),
        false,
        `${full} must not be a symlink`,
      );
      if (stat.isDirectory()) {
        await walk(full);
      } else {
        files.set(path.relative(root, full), await fs.readFile(full));
      }
    }
  }
  await walk(root);
  return files;
}

test(".agents/skills/generate-product-doc has real files matching skills/generate-product-doc", async () => {
  const expected = await readRealFileTree(
    path.join(packageRoot, "skills", "generate-product-doc"),
  );
  const actual = await readRealFileTree(
    path.join(packageRoot, ".agents", "skills", "generate-product-doc"),
  );
  assert.deepEqual(
    [...actual.keys()].toSorted(),
    [...expected.keys()].toSorted(),
  );
  for (const [rel, contents] of expected) {
    assert.deepEqual(
      actual.get(rel),
      contents,
      `.agents/skills/generate-product-doc/${rel} drifted from skills/generate-product-doc/${rel}`,
    );
  }
});

test("product-doc validate rejects broken source symbols and line ranges", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-val-ref-"));
  const specDir = path.join(root, ".productdoc", "specs", "check");
  const cover = path.join(specDir, "README.md");
  try {
    await fs.mkdir(path.join(root, "src"), { recursive: true });
    await fs.mkdir(specDir, { recursive: true });
    await fs.writeFile(
      path.join(root, "src", "greet.ts"),
      "export function greet(name: string) {\n  return `Hello, ${name}`;\n}\n",
    );

    // Valid symbol and line-range references pass.
    await fs.writeFile(
      cover,
      "# Cover\n\nCalls [[src/greet.ts#greet]] at [[src/greet.ts#L1-L3]].\n",
    );
    const valid = await runCli(["validate", specDir, "--root", root]);
    assert.equal(valid.exitCode, 0, valid.stdout + valid.stderr);

    // Missing symbol fails and names the page.
    await fs.writeFile(
      cover,
      "# Cover\n\nBroken [[src/greet.ts#doesNotExist]].\n",
    );
    const missingSym = await runCli(["validate", specDir, "--root", root]);
    assert.equal(missingSym.exitCode, 1);
    assert.match(missingSym.stdout + missingSym.stderr, /README\.md/);
    assert.match(missingSym.stdout + missingSym.stderr, /doesNotExist/);

    // Out-of-range line number fails.
    await fs.writeFile(cover, "# Cover\n\nPast EOF [[src/greet.ts#L1-L99]].\n");
    const badRange = await runCli(["validate", specDir, "--root", root]);
    assert.equal(badRange.exitCode, 1);
    assert.match(badRange.stdout + badRange.stderr, /Invalid line range/);

    // Missing file fails.
    await fs.writeFile(cover, "# Cover\n\nMissing [[src/nope.ts]].\n");
    const missingFile = await runCli(["validate", specDir, "--root", root]);
    assert.equal(missingFile.exitCode, 1);
    assert.match(missingFile.stdout + missingFile.stderr, /Could not read/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("buildPreviews retries once with --bypass-lock when Vite 8 reports another build process", async () => {
  const { buildPreviews } = await import("./previewBuild.js");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-lock-"));
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-out-"));
  try {
    const script = path.join(root, "fake-vite.mjs");
    await fs.writeFile(
      script,
      [
        'import fs from "node:fs";',
        'import path from "node:path";',
        'if (!process.argv.includes("--bypass-lock")) {',
        '  console.error("Error: Found another Vite build process for this project (PID 1).\\nPass --bypass-lock to bypass this check.");',
        "  process.exit(1);",
        "}",
        'fs.writeFileSync(path.join(process.env.PRODUCT_DOC_OUT, "previews.html"), "<!doctype html>");',
      ].join("\n"),
    );
    const build = {
      root,
      file: path.join(root, ".productdoc", "previews.json"),
      config: {
        build: `${JSON.stringify(process.execPath)} ${JSON.stringify(script)}`,
      },
    };
    const result = await buildPreviews(build, outDir);
    assert.equal(result, undefined);
    const html = await fs.readFile(path.join(outDir, "previews.html"), "utf8");
    assert.equal(html, "<!doctype html>");

    // Real build errors without --bypass-lock still fail without hanging.
    const failing = await buildPreviews(
      {
        ...build,
        config: {
          build: `${JSON.stringify(process.execPath)} -e "console.error('syntax error'); process.exit(1)"`,
        },
      },
      outDir,
    );
    assert.ok(failing instanceof Error);
    assert.match(failing.message, /failed with exit code 1/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outDir, { recursive: true, force: true });
  }
});
