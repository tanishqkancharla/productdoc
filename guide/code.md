# Code and changes cards

Show enough code for a developer to see the inputs and the result. Highlight lines with `{2-3}` after the language, and title the block with `[Title]`. Explain lines at the bottom of the block:

- `// [!note L3 symbol] text` or `// [!note L3-L5 symbol] text` for a name on specific lines.
- `// [!note symbol] text` for a name across the whole block.
- `// [!note L3-L5] text` for a snippet.

````md
```ts {2-3} [Caller response]
const response = await client.saveRecord({ name: "" });
// before: { ok: true }
// after:  { ok: false, error: "name must not be empty" }
// [!note L3] The form can show this error beside the name field.
```
````

For a code or prose patch, use a `diff` fence.

A `changes` fence ends a page about committed work. Its first line is the commit SHA or `<base>..<head>` range. Then list the files a reviewer should read in order, entry point first and then down the layers. After `ignore:`, list mechanical files such as lockfiles, snapshots, fixtures, and generated code. Every changed file belongs in one list or the other. Leave the fence empty to show uncommitted changes.

````md
```changes
a1b2c3d
src/request.ts
src/validate.ts

ignore:
src/request.test.ts
```
````

## Review commits from another local repository

Keep the document in the main checkout. Give the second checkout a short name, such as `api`, and set `PRODUCTDOC_REPO_api=../service` when running `serve`, `validate`, or `share`. Relative paths start at the workspace root. Only map trusted checkouts for a document you trust. Use lowercase letters, digits and underscores, starting with a letter.

Use the name before a commit or range in both source links and changes cards. Paths start at the named repository's root:

````md
The server checks the request here: [[api@a1b2c3d..e4f5a6b:src/request.ts#L12-L18]].

```changes
api@a1b2c3d..e4f5a6b
src/request.ts
```
````

The second repository is pinned. Restart `serve` after adding or changing its pins. Its uncommitted files and range picker are not available. A share includes the complete changed files for each referenced revision, including files outside the selected lines and files under `ignore:`, and any unchanged files referenced at that revision. Check the full diffs before sharing. The direct GitHub viewer cannot resolve local checkout names.
