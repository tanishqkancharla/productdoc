import assert from "node:assert/strict";
import test from "node:test";
import { commentsKey, formatComments, loadComments } from "./comments.ts";
import {
  legacyStorageKey,
  readMigratedStorage,
  writeMigratedStorage,
} from "./storage.ts";

test("copied comments name file lines, quote the text, and keep code fences intact", () => {
  const markdown = formatComments({
    title: "Walkthrough",
    source: "specs/walkthrough.md",
    comments: [
      {
        id: "a",
        body: "Say which version.\nOr drop it.",
        anchor: {
          kind: "text",
          quote: "with md4x",
          prefix: "",
          suffix: "",
          offset: 0,
          display: "with md4x",
          section: "Parsing",
        },
      },
      {
        id: "b",
        body: "Group these.",
        anchor: {
          kind: "lines",
          target: "excerpt:src/a.ts#20-30",
          path: "src/a.ts",
          side: undefined,
          start: 2,
          end: 3,
          // An excerpt from line 20 shows its first line as 1.
          lineOffset: 19,
          lines: ["const a = `x`;", "const b = ```y```;"],
          context: "file excerpt in the document",
        },
      },
      {
        id: "c",
        body: "Why remove this?",
        anchor: {
          kind: "lines",
          target: "panel:working",
          path: "README.md",
          side: "deletions",
          start: 7,
          end: 7,
          lineOffset: 0,
          lines: ["old line"],
          context: "Diff panel: Uncommitted",
        },
      },
    ],
  });
  assert.equal(
    markdown,
    `Review comments on "Walkthrough" (specs/walkthrough.md):

1. In "Parsing":
   > with md4x

   Say which version.
   Or drop it.

2. src/a.ts:21-22 (file excerpt in the document):
   \`\`\`\`ts
   const a = \`x\`;
   const b = \`\`\`y\`\`\`;
   \`\`\`\`

   Group these.

3. README.md:7 (Diff panel: Uncommitted, removed lines):
   \`\`\`md
   old line
   \`\`\`

   Why remove this?
`,
  );
});

function textComment(id: string, section: string) {
  return {
    id,
    body: `Comment ${id}.`,
    anchor: {
      kind: "text" as const,
      quote: "x",
      prefix: "",
      suffix: "",
      offset: 0,
      display: "x",
      section,
    },
  };
}

test("a spec's comments go under each page's title and keep counting", () => {
  const markdown = formatComments({
    title: "Sessions",
    source: ".diffmap/specs/sessions",
    comments: [],
    pages: [
      { title: "Sessions", comments: [textComment("a", "Goals")] },
      { title: "Phase 1: Table", comments: [] },
      {
        title: "Phase 2: Write",
        comments: [textComment("b", "Today"), textComment("c", "Proposed")],
      },
    ],
  });
  assert.equal(
    markdown,
    `Review comments on "Sessions" (.diffmap/specs/sessions):

## Sessions

1. In "Goals":
   > x

   Comment a.

## Phase 2: Write

2. In "Today":
   > x

   Comment b.

3. In "Proposed":
   > x

   Comment c.
`,
  );
});

test("browser storage migrates legacy diffmap keys without resurrecting deleted entries", (t) => {
  const data = new Map<string, string>();
  let failWrites = false;
  const fakeStorage = {
    // oxlint-disable-next-line unicorn/no-null -- Storage.getItem returns null for missing keys.
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrites) throw new Error("QuotaExceededError");
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: fakeStorage,
    configurable: true,
    writable: true,
  });
  t.after(() => {
    if (previous === undefined)
      delete (globalThis as Record<string, unknown>).localStorage;
    else Object.defineProperty(globalThis, "localStorage", previous);
  });

  const saved = [textComment("legacy-1", "Intro")];
  const newKey = commentsKey("/sessions");
  const oldKey = legacyStorageKey(newKey)!;
  assert.equal(newKey, "productdoc-comments:/sessions");
  assert.equal(oldKey, "diffmap-comments:/sessions");

  // If quota prevents writing the new key, legacy comments stay intact and readable.
  data.set(oldKey, JSON.stringify(saved));
  failWrites = true;
  assert.deepEqual(loadComments(newKey), saved);
  assert.equal(data.has(oldKey), true);
  assert.equal(data.has(newKey), false);

  // Once writes succeed, reading migrates to the new key and removes the old key.
  failWrites = false;
  assert.deepEqual(loadComments(newKey), saved);
  assert.equal(data.has(newKey), true);
  assert.equal(data.has(oldKey), false);

  // Deleting all comments clears both keys so reload never resurrects old comments.
  data.set(oldKey, JSON.stringify(saved));
  writeMigratedStorage(newKey, oldKey, undefined);
  assert.deepEqual(loadComments(newKey), []);
  assert.equal(data.has(newKey), false);
  assert.equal(data.has(oldKey), false);

  // Reviewed state uses the same migration contract.
  data.set("diffmap-reviewed:/sessions", '{"src/a.ts":42}');
  assert.equal(
    readMigratedStorage(
      "productdoc-reviewed:/sessions",
      legacyStorageKey("productdoc-reviewed:/sessions"),
    ),
    '{"src/a.ts":42}',
  );
  assert.equal(data.has("productdoc-reviewed:/sessions"), true);
  assert.equal(data.has("diffmap-reviewed:/sessions"), false);
});
