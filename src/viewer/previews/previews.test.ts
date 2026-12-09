import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { configCandidates, deploymentUrl } from "../../productdocConfig.js";
import { loadSpecFiles } from "../../preview/protocol.js";
import { readProductdocConfig } from "../../readProductdocConfig.js";
import { parseFlow } from "../../parseFence.js";
import { parseViewerDocument } from "../../parseViewer.js";
import { storyLabel, storyLabelFromId } from "./config.ts";
import { layoutFlow, stateChildren, statePath } from "./flowTree.ts";

const logIn = [
  "auth-log-in--empty",
  "  auth-log-in--filled: Fill in email and password",
  "    auth-log-in--wrong-password: Log in with the wrong password",
  "    auth-log-in--two-factor: Log in to a 2-factor account",
  "      auth-log-in--signed-in: Enter the code",
  '  auth-log-in--forgot: Click "Forgot password?"',
].join("\n");

test("a flow is a tree of stories, each reached by one action from the state above it", () => {
  const { states, problem } = parseFlow(logIn);
  assert.equal(problem, undefined);
  assert.deepEqual(
    states.map((state) => [state.story, state.parent, state.action]),
    [
      ["auth-log-in--empty", undefined, undefined],
      ["auth-log-in--filled", 0, "Fill in email and password"],
      ["auth-log-in--wrong-password", 1, "Log in with the wrong password"],
      ["auth-log-in--two-factor", 1, "Log in to a 2-factor account"],
      ["auth-log-in--signed-in", 3, "Enter the code"],
      ["auth-log-in--forgot", 0, 'Click "Forgot password?"'],
    ],
  );
  assert.deepEqual(statePath(states, 4), [
    "auth-log-in--empty",
    "auth-log-in--filled",
    "auth-log-in--two-factor",
    "auth-log-in--signed-in",
  ]);
  assert.deepEqual(stateChildren(states, 1), [2, 3]);
});

test("a flow names what is wrong with it", () => {
  for (const [source, reason] of [
    ["", "at least its starting story"],
    ["auth-log-in--empty: Open the page", "is the starting state"],
    ["auth-log-in--empty\n  auth-log-in--filled", "needs the action"],
    ["auth-log-in--empty\nauth-log-in--filled: Fill", "is not indented"],
    ["auth-log-in--empty\n  Filled: Fill", "nor a Storybook story ID"],
    [
      "auth-log-in--empty\n  auth-log-in--filled: Fill\n  auth-log-in--filled: Again",
      "twice",
    ],
  ] as const) {
    assert.match(parseFlow(source).problem ?? "", new RegExp(reason));
  }
  assert.match(
    String(
      parseViewerDocument(
        "# Log in\n\n```flow\nauth-log-in--empty\n  auth-log-in--filled\n```\n",
        "spec.md",
      ),
    ),
    /needs the action/,
  );
  assert.match(
    String(
      parseViewerDocument("# Buttons\n\n```preview\nPrimary\n```\n", "spec.md"),
    ),
    /or a Storybook story ID/,
  );
  // serve passes one dev app through its address, so two ports in one spec can't both show.
  assert.match(
    String(
      parseViewerDocument(
        "# App\n\n```preview\nhttp://localhost:3000/a\nhttp://localhost:3001/b\nhttps://example.com\n```\n",
        "spec.md",
      ),
    ),
    /one running dev app, but this preview names http:\/\/localhost:3000 and http:\/\/localhost:3001/,
  );
  for (const ref of [
    "media/Button.preview.tsx",
    "Button.preview.tsx#primary-1",
  ])
    assert.match(
      String(
        parseViewerDocument(
          `# Buttons\n\n\`\`\`preview\n${ref}\n\`\`\`\n`,
          "spec.md",
        ),
      ),
      /or a Storybook story ID/,
    );
  const files = parseFlow(
    "media/LogIn.preview.tsx#Empty\n  media/LogIn.preview.tsx#Filled: Fill in the form",
  );
  assert.equal(files.problem, undefined);
  assert.deepEqual(
    files.states.map((state) => state.story),
    ["media/LogIn.preview.tsx#Empty", "media/LogIn.preview.tsx#Filled"],
  );
});

test("the map puts each state right of the one it follows, centered on its own states", () => {
  const { states } = parseFlow(logIn);
  const layout = layoutFlow(states);
  assert.equal(layout.columns, 4);
  assert.equal(layout.rows, 3);
  const at = (index: number) => layout.placements[index]!;
  assert.deepEqual(
    states.map((_, index) => at(index).column),
    [0, 1, 2, 2, 3, 1],
  );
  assert.equal(at(4).row, at(3).row);
  assert.ok(at(1).row > at(2).row && at(1).row < at(3).row);
  assert.ok(at(0).row > at(1).row && at(0).row < at(5).row);
});

test("stories read by name, from the page or from their IDs", () => {
  assert.equal(storyLabel("WrongPassword"), "Wrong Password");
  assert.equal(storyLabel("TwoFactor"), "Two Factor");
  assert.equal(
    storyLabelFromId("auth-log-in--wrong-password"),
    "Wrong Password",
  );
  assert.equal(
    storyLabelFromId("media/log-in.preview.tsx#WrongPassword"),
    "Wrong Password",
  );
});

test(".productdoc/config.json and legacy .diffmap/config.json are found above the spec and checked", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "productdoc-config-"));
  try {
    const spec = path.join(root, ".productdoc", "specs", "login");
    await fs.mkdir(spec, { recursive: true });
    assert.deepEqual(await readProductdocConfig(spec), {
      file: undefined,
      config: {},
    });

    // Legacy .diffmap/config.json works when no .productdoc/config.json exists.
    const legacyFile = path.join(root, ".diffmap", "config.json");
    const legacyConfig = {
      previews: { local: "http://127.0.0.1:5200/previews.html" },
      flows: { transitions: "render", viewport: { width: 1024, height: 720 } },
    };
    await fs.mkdir(path.dirname(legacyFile), { recursive: true });
    await fs.writeFile(legacyFile, JSON.stringify(legacyConfig));
    assert.deepEqual(await readProductdocConfig(spec), {
      file: legacyFile,
      config: legacyConfig,
    });

    // At the same directory, .productdoc/config.json wins over .diffmap/config.json.
    const newFile = path.join(root, ".productdoc", "config.json");
    const newConfig = {
      previews: { local: "http://127.0.0.1:5300/previews.html" },
    };
    await fs.writeFile(newFile, JSON.stringify(newConfig));
    assert.deepEqual(await readProductdocConfig(spec), {
      file: newFile,
      config: newConfig,
    });

    // Invalid .productdoc/config.json stops with an error rather than silently falling back to legacy.
    await fs.writeFile(
      newFile,
      JSON.stringify({ flows: { transitions: "animate" } }),
    );
    const wrong = await readProductdocConfig(spec);
    assert.ok("error" in wrong);
    assert.equal(wrong.file, newFile);

    // Nearest directory wins over parent directory even if the nearest config uses legacy spelling.
    const nestedLegacy = path.join(spec, ".diffmap", "config.json");
    const nestedConfig = {
      previews: { local: "http://127.0.0.1:5400/previews.html" },
    };
    await fs.mkdir(path.dirname(nestedLegacy), { recursive: true });
    await fs.writeFile(nestedLegacy, JSON.stringify(nestedConfig));
    assert.deepEqual(await readProductdocConfig(spec), {
      file: nestedLegacy,
      config: nestedConfig,
    });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("a pull request's preview deployment URL is filled from the pull request", () => {
  const target = {
    sha: "abc1234",
    branch: "cursor/Flow_preview-spec",
    pull: 40,
  };
  assert.equal(
    deploymentUrl(
      "https://app-git-{branch}.vercel.app/previews.html?sha={sha}",
      target,
    ),
    "https://app-git-cursor-flow-preview-spec.vercel.app/previews.html?sha=abc1234",
  );
  assert.equal(
    deploymentUrl("https://deploy-preview-{pull}--app.netlify.app/", target),
    "https://deploy-preview-40--app.netlify.app/",
  );
  const byCommit = deploymentUrl(
    "https://deploy-preview-{pull}--app.netlify.app/",
    { sha: "abc1234" },
  );
  assert.ok(byCommit instanceof Error);
  assert.match(byCommit.message, /\{pull\}/);
});

test("on GitHub, the config nearest the spec wins, up to the repo root", () => {
  assert.deepEqual(configCandidates(".productdoc/specs/login"), [
    ".productdoc/specs/login/.productdoc/config.json",
    ".productdoc/specs/login/.diffmap/config.json",
    ".productdoc/specs/.productdoc/config.json",
    ".productdoc/specs/.diffmap/config.json",
    ".productdoc/.productdoc/config.json",
    ".productdoc/.diffmap/config.json",
    ".productdoc/config.json",
    ".diffmap/config.json",
  ]);
  assert.deepEqual(configCandidates(""), [
    ".productdoc/config.json",
    ".diffmap/config.json",
  ]);
});

test("loadSpecFiles matches Vite-normalized keys from .productdoc/ without colliding with .diffmap/", async () => {
  const productdocMod = { default: { title: "ProductdocButton" } };
  const diffmapMod = { default: { title: "DiffmapButton" } };
  const otherMod = { default: { title: "Other" } };
  const files = {
    "./specs/buttons/media/Button.preview.tsx": async () => productdocMod,
    "./specs/other/media/Other.preview.tsx": async () => otherMod,
    "../.diffmap/specs/buttons/media/Button.preview.tsx": async () =>
      diffmapMod,
  };

  const productdocLoaded = await loadSpecFiles(
    files,
    ".productdoc/specs/buttons",
  );
  assert.deepEqual(productdocLoaded.problems, []);
  assert.deepEqual(productdocLoaded.modules, {
    "media/Button.preview.tsx": productdocMod,
  });

  const diffmapLoaded = await loadSpecFiles(files, ".diffmap/specs/buttons");
  assert.deepEqual(diffmapLoaded.problems, []);
  assert.deepEqual(diffmapLoaded.modules, {
    "media/Button.preview.tsx": diffmapMod,
  });

  // Root-level Vite configs still emit ../.productdoc/specs/... keys.
  const fromRoot = await loadSpecFiles(
    {
      "../../.productdoc/specs/buttons/media/Button.preview.tsx": async () =>
        productdocMod,
    },
    ".productdoc/specs/buttons",
  );
  assert.deepEqual(fromRoot.problems, []);
  assert.deepEqual(fromRoot.modules, {
    "media/Button.preview.tsx": productdocMod,
  });
});
