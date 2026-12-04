# Live previews

A `preview` or `flow` block puts an iframe of the app's own preview page in the doc. Each iframe loads the whole app, so these blocks cost far more than anything else in a doc. Five of the 11 docs sampled use them.

What the app's preview page is matters most. Four of those five docs point `previews.local` at a Vite dev server, which serves hundreds of unbundled modules. One points at a built page.

| Page                    | Preview page          | Requests | Downloaded | Settled, local | Settled, laptop | Settled, phone |
| ----------------------- | --------------------- | -------- | ---------- | -------------- | --------------- | -------------- |
| 6 `preview` blocks      | Vite dev server       | 845      | 46 MB      | 3.3 s          | 21.1 s          | 48.4 s         |
| 3 `flow` states         | Built `previews.html` | 21       | 4.6 MB     | 0.9 s          | 2.6 s           | 7.1 s          |
| No previews (for scale) | —                     | 18       | 2.0 MB     | 0.4 s          | 1.4 s           | 3.8 s          |

These were measured against `127.0.0.1` with throttling, not through a portal, because preview pages only talk to a viewer on localhost (see the end of this page). "Laptop" and "phone" here use the same throttling as the other pages, without compression, so the totals are larger than through a portal.

## Why it is slow

- **Every `preview` block starts at once.** [[src/viewer/previews/PreviewFrame.tsx#L40-L41]] has a `lazy` option that waits until the frame is near the screen, but only `flow` blocks pass it ([[src/viewer/previews/FlowBlock.tsx#L398-L404]]). A page of six previews boots six copies of the app while the reader looks at the first one.
- **A dev server is the slowest way to serve the app.** Each module is its own request, and the browser revalidates many of them even on a warm reload (85 304s), so a warm reload of that page still took 5 s on a laptop.
- **A built preview page is still large.** The one built page is a single 1.6 MB script. It is cached after the first frame, but each frame still runs it.

## Fix 1: lazy previews and built preview pages

```ts [What changed]
// PreviewBlock: same as FlowBlock already does
<PreviewFrame page={page.url} lazy /* load within 300px of the screen */ />;

// guide previews: for a doc someone will read, serve a build
// "local": "http://localhost:4173/previews.html"  // vite build, then vite preview
// [!note L5] One bundled script instead of hundreds of modules; the dev server stays for editing stories.
```

Built, not yet committed:

- [[src/viewer/previews/PreviewBlock.tsx]] now passes `lazy`, so a `preview` block starts the app only within 300 px of the screen, as `flow` blocks already did.
- `guide previews` now tells agents to serve a build of the preview page (`vite build`, then `vite preview`) when they hand a doc to someone.

See [Results](06-results.md) for before and after numbers.

## Related, not about speed

In this sample, preview blocks only worked when the viewer was on `localhost`: the preview page answers only viewers on localhost or diffmap.dev ([[src/preview/protocol.ts]]), and dev-server pages also send `frame-ancestors` for those origins. Through an Amp portal the blocks stayed empty in all five docs. That is a separate fix, but it means readers who open these docs through a portal never pay this cost — they just don't see the previews.
