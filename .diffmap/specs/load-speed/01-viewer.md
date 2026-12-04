# The viewer

When someone opens a doc that `serve` runs, the browser loads the viewer's code, fetches the page as JSON, and draws it. Code blocks get syntax colors once Shiki loads, and screenshots, diagrams, and previews fill in after.

Opening a plain doc through a portal on a laptop:

```mermaid [Opening a doc today]
sequenceDiagram
    participant B as Browser
    participant S as serve
    B->>S: GET /
    S-->>B: HTML + preload
    B->>S: preload (unused)
    B->>S: index.js, 460 KB
    Note over B,S: Code runs: 0.3 s laptop, 1.2 s phone
    B->>S: page and spec JSON
    S-->>B: 5–30 KB
    Note over B,S: First text: 0.6 s laptop, 2.0 s phone
    B->>S: grammars, images, ELK
```

The HTML preloads `/__diffmap/document`, but the viewer then asks for a different URL, so the page JSON it uses waits until the code has run (fix 3 below).

## Where the time goes

Cold load, laptop through a portal (phone in brackets). "Settled" is when the network goes quiet and everything has drawn.

| Doc                                  | First text      | Settled         | Code downloaded | Main thread busy |
| ------------------------------------ | --------------- | --------------- | --------------- | ---------------- |
| Plain, 7 pages                       | 0.59 s (1.97 s) | 0.80 s (2.60 s) | 528 KB          | 0.24 s (1.21 s)  |
| 17 pages, code blocks                | 0.67 s (1.96 s) | 0.98 s (2.73 s) | 542 KB          | 0.29 s (1.31 s)  |
| Mermaid diagrams                     | 0.73 s (1.89 s) | 0.80 s (2.16 s) | 448 KB          | 0.30 s (1.10 s)  |
| `services` diagrams + 18 screenshots | 0.72 s (2.20 s) | 1.87 s (4.90 s) | 935 KB          | 0.52 s (2.24 s)  |

On a laptop the network and the code share the cost. On a phone the code is most of it: the warm reload, with everything cached, still takes 1.5 s to show text.

## Fix 3: fetch the page with the HTML

[[index.html#L51-L56]] preloads `/__diffmap/document`, but [[src/viewer/main.tsx#loadPage]] asks for `/__diffmap/document?page=`. The URLs differ, so the browser downloads the page twice, and the fetch it uses starts only after the code has run (190 ms after the HTML on a fast laptop; later on a phone).

```ts [What changed: preload the URL the viewer fetches]
// serve.ts, sendIndex: rewrite index.html's preload to the URL main.tsx requests
const documentUrl = `/__diffmap/document?${new URLSearchParams({ page: pageSegment(pathname) })}`;
html = html.replace(
  'href="/__diffmap/document"',
  `href="${escapeHtml(documentUrl)}"`,
);
// [!note L2] Built the same way as main.tsx's loadPage, so a space is `+` in both and the browser reuses the preload.
```

Built, not yet committed: [[src/serve.ts#sendIndex]] now writes the page's own URL into the preload, and [[index.html]] also preloads `/__diffmap/spec`. Each open makes one request less, and both fetches start with the HTML. The time saved was within noise in our runs (about 25 ms on a laptop); see [Results](06-results.md).

## Fix 4: cache screenshots and load them lazily

[[src/serve.ts#L341-L354]] sends media with no `Cache-Control`, `ETag`, or `Last-Modified`, so a reload downloads every screenshot again: 1.7 MB for the 18-screenshot page, every time. [[src/viewer/Media.tsx#L80-L82]] also loads every image on the page at once, even far below the fold.

```ts [Proposed]
// serve.ts: let the browser revalidate instead of re-downloading
headers["etag"] = `"${stat.size}-${stat.mtimeMs}"`;
headers["cache-control"] = "no-cache"; // revalidate, answer 304 when unchanged
if (req.headers["if-none-match"] === headers["etag"]) return send304(res);

// Media.tsx: only fetch images near the screen
<img src={url} alt={props.alt} loading="lazy" decoding="async" />;
```

On that page a warm reload drops from 2.1 MB to about 60 KB, and settles in about 0.4 s instead of 0.8 s on a laptop (estimate, from the plain docs' warm numbers).

## Fix 5: ship less code up front

The viewer is one 1.55 MB script that every doc runs before anything shows. What is in it:

| Package                    | Size   | Needed for                           |
| -------------------------- | ------ | ------------------------------------ |
| `@pierre/diffs`            | 401 KB | Code blocks, diffs, the source panel |
| `react-dom`                | 203 KB | Everything                           |
| `react-aria` + components  | 229 KB | Buttons, menus, tooltips             |
| Viewer code (`src/viewer`) | 158 KB | Everything                           |
| `motion`                   | 135 KB | Animations                           |
| `@radix-ui/colors`         | 98 KB  | Every color scale, most unused       |
| `lodash`                   | 70 KB  | A few helpers                        |

The shared web build already splits `ViewerApp` into its own chunk; the local build ([[vite.viewer.config.ts]]) does not split at all. Loading the diff view, source panel, and `changes` card only when a page has them, and importing only the color scales Maui uses, would cut roughly a third of the code (estimate). On a phone that is roughly 0.3–0.4 s less before first text.

## Fix 6: lay out `services` diagrams off the main thread

[[src/viewer/serviceLayout.ts#L83-L88]] loads ELK (1.4 MB) only when a page has a `services` diagram, which is right. But the layout then runs on the main thread: 313 ms on a laptop, about 1.2 s on a phone, with the page frozen. ELK ships a worker build, so the same call can run in a worker.

```ts [Proposed]
// serviceLayout.ts
elk ??= import("elkjs/lib/elk-api.js").then(
  (m) => new m.default({ workerFactory: () => new Worker(elkWorkerUrl) }),
);
// [!note L2] Same ELK API; layout() now resolves from a worker.
```

## Smaller costs

- **Syntax colors:** Shiki's JavaScript regex engine takes 110–130 ms of main-thread time per load on a laptop, and each language grammar is another 170 KB download (`typescript`, `tsx`). Text shows first, so this is mostly felt as code colors arriving late.
- **Page switches** take 60–150 ms on a laptop and 250–550 ms on a phone. The server caches each page's JSON, so this is fine.
