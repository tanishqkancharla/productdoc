# Share links

A share link at share.productdoc.dev renders the same doc in the browser from files the worker stores. It is about 3× slower than the same doc served locally: first text at 2.1–2.5 s on a laptop and 4.6 s on a phone, against 0.6 s and 2.0 s locally.

```mermaid [Opening a share link today]
sequenceDiagram
    participant B as Browser
    participant W as Worker
    B->>W: GET /d/id, 0.27 s
    B->>W: 12 scripts, 1.2 MB
    Note over B,W: Code runs
    B->>W: document info, 0.35 s
    B->>W: page sources, 0.2–0.35 s
    B->>W: changes and files, 0.2 s
    Note over B,W: Parse Markdown, then first text
```

## Why it is slow

1. **The diagram library ships on every link.** In the web build, ELK lands in the shared `styles` chunk that every share link loads. That chunk is 781 KB of the 1.2 MB a link downloads. ELK is there because the Mermaid renderer, `beautiful-mermaid`, imports it, and share links draw Mermaid in the browser. So a doc with a Mermaid block does need it, but every other doc downloads it for nothing.
2. **Four round trips before the page can draw.** [[src/cloud/client/SharedApp.tsx#loadDocument]] fetches the document info only after the code runs, then every page's source, then the changes and files. On a laptop that chain is about 0.9 s.
3. **Warm loads revalidate every script.** Hashed files under `/assets/` are sent with `cache-control: public, max-age=0, must-revalidate`, so a reload asks again for all of them (21 revalidations). Warm first text is 0.5–0.6 s, against 0.34 s locally where they are cached as immutable.
4. **Parsing runs in the browser.** The link parses Markdown, HTML, and Mermaid client-side (`md4x`, `parse5`, and `beautiful-mermaid`, about 330 KB of the shared chunk before compression) where `serve` does it once on the server.

## Fix 2: load share links like local docs

Built, not yet committed. See [Results](06-results.md) for before and after numbers.

- **Mermaid's renderer loads only when a page has a Mermaid block.** [[src/mermaid.ts#loadMermaid]] imports `beautiful-mermaid` (and with it ELK) on demand. Node loads it up front, so `serve`, `validate`, and `share` parse as before. The share page loads it only when [[src/mermaid.ts#hasMermaid]] finds a block.
- **Hashed files are cached for good.** `gist/public/_headers` sends `Cache-Control: public, max-age=31536000, immutable` for `/assets/*` on Cloudflare.
- **The document fetch starts with the page.** The reader's HTML response carries a `Link: </api/documents/<id>>; rel="preload"` header ([[src/cloud/reader.ts#respondReader]]).
- **Pages, changes, and files load in one round** in [[src/cloud/client/SharedApp.tsx#loadDocument]], with the Mermaid renderer alongside.

```ts [What a share link does now]
const info = await fetch(`/api/documents/${id}`); // preloaded by the HTML response
const loadPages = fetchPageSources(info.manifest);
const [pages, changes, files] = await Promise.all([
  loadPages,
  getJson(changesUrl),
  getJson(filesUrl),
  loadPages.then((sources) =>
    hasMermaid(sources) ? loadMermaid() : undefined,
  ),
]);
// [!note L7] ELK downloads only for documents that draw Mermaid.
```

Still open: page sources start only after the code runs. Returning them with the document info would save one more round trip.
