# Server start

`serve` reads every page, parses it, draws its Mermaid diagrams, and reads the git changes its `changes` cards name, before it answers the first request ([[src/serve.ts#startServer]]).

| Doc                                              | Pages | Time until `serve` answers |
| ------------------------------------------------ | ----- | -------------------------- |
| Plain docs (6 of the sample)                     | 4–8   | 0.27 s                     |
| Mermaid and code, 5 pages                        | 5     | 0.47 s                     |
| 17 pages                                         | 17    | 0.42 s                     |
| Commit `changes` cards, 8 pages                  | 8     | 1.0–1.2 s                  |
| Commit `changes` cards with screenshots, 8 pages | 8     | 1.8–2.6 s                  |

About 0.16 s of every start is loading the server's own modules, so plain docs are near the floor.

## Fix 7: read commit changes faster

The slow start in the last row ran 602 git commands, 500 of them `git show <sha>:<path>` for each changed file at each end of each commit, one at a time. Each screenshot read took about 0.2 s, and git time added up to 5.8 s across all the processes.

```ts [Proposed]
// git.ts, readChanges
// 1. One `git cat-file --batch` process per commit instead of one `git show` per file
// 2. Skip contents of binary files; the viewer shows them as images, not text diffs
// 3. Read revs in parallel, or on the first request that needs them
const contents = await catFileBatch(
  root,
  files.filter((f) => !f.binary).map((f) => `${rev}:${f.path}`),
);
```

Expected: under 0.5 s for these docs (estimate). Only docs with commit `changes` cards gain; 2 of the 11 sampled have them.

## npx and package size

The first `npx product-doc@latest` on a machine took 3.5 s, and 0.5 s once cached. The package unpacks to 14.6 MB in 494 files, mostly about 400 Shiki language grammars in `viewer-dist`. Trimming grammars would shorten the first run, but agents run `npx` once per orb, so this is a low priority.

## Related, not about speed

Two docs in this repository's `.diffmap/specs/` do not start at all here, because their `changes` cards name commits that are not in this checkout. `serve` stops with "Commit … is not in this repository" instead of showing the doc with that card marked missing.
