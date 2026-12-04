# Results

Before and after numbers for fixes 1–3. "Before" is product-doc 0.18.0 from npm, and "after" is this checkout with the fixes, not yet committed. Each number is the median of three runs, with the same throttling as [How we measured](05-method.md). Times are in seconds.

## Fix 1: live previews

The UI previews spec's examples page has six `preview` and `flow` blocks. Its preview page is this repository's own: first served by the Vite dev server, then from `vite build` and `vite preview`, as the guide now says to do.

| Version                             | Laptop: settled | Phone: settled | Local: settled | Laptop: warm reload settled | Requests |
| ----------------------------------- | --------------- | -------------- | -------------- | --------------------------- | -------- |
| Before, dev server                  | 20.9            | 48.1           | 3.19           | 5.18                        | 839      |
| After, dev server (lazy blocks)     | 19.8            | 3.5            | 1.00           | 1.35                        | 148      |
| Before, built previews              | 2.10            | 5.93           | 1.13           | 1.06                        | 77       |
| After, built previews (lazy blocks) | **1.72**        | **3.58**       | **0.62**       | **0.61**                    | 21       |

- Lazy blocks keep off-screen previews from starting. On a phone, the first preview sits below the fold, so the page now loads no preview at all until the reader scrolls.
- On a laptop the first preview is on screen, so it still loads the whole dev-server app: 46 MB in 148 requests. Only a built preview page fixes that.
- A page whose previews are all on screen doesn't change: the mobile plan's cover settled in 2.0 s on a laptop before and after.

In a test spec with six previews, three on screen at 1280×900, three frames started on open and the other three when scrolled to:

![The lower previews, loaded after scrolling to them](media/results/lazy-previews.png)

## Fix 2: share links

Both versions ran on the local share stack (`alchemy dev`) behind an Amp portal, with the same two docs shared to each: product-doc lessons (10 pages, no Mermaid) and telemetry failure reasons (4 pages, Mermaid diagrams).

| Doc        | Profile | First text before | First text after | Warm reload before | Warm reload after | Downloaded before | Downloaded after |
| ---------- | ------- | ----------------- | ---------------- | ------------------ | ----------------- | ----------------- | ---------------- |
| No Mermaid | Laptop  | 1.01              | **0.73**         | 0.25               | **0.16**          | 1.15 MB           | **0.70 MB**      |
| No Mermaid | Phone   | 2.84              | **2.15**         | 0.76               | **0.65**          | 1.15 MB           | **0.70 MB**      |
| Mermaid    | Laptop  | 1.09              | **0.99**         | 0.25               | **0.17**          | 1.31 MB           | 1.30 MB          |
| Mermaid    | Phone   | 3.03              | **2.62**         | 0.80               | **0.65**          | 1.31 MB           | 1.30 MB          |

- A doc without Mermaid no longer downloads ELK: 39% less, and first text 24–28% sooner.
- A doc with Mermaid still downloads ELK, but starts the document fetch with the HTML, so its text also shows sooner.
- Warm reloads no longer ask the server about every script.
- The local stack answers the document request in about 40 ms. In production it took 350 ms, all of which the early fetch now overlaps with the code download, so the gain there should be larger than here (estimate).

## Fix 3: page preload

| Doc            | Profile | First text before | First text after | Requests before | Requests after |
| -------------- | ------- | ----------------- | ---------------- | --------------- | -------------- |
| Plain, 7 pages | Laptop  | 0.61              | 0.58             | 18              | 17             |
| Plain, 7 pages | Phone   | 1.85              | 1.87             | 18              | 17             |
| 17 pages       | Laptop  | 0.64              | 0.65             | 19              | 18             |
| 17 pages       | Phone   | 1.95              | 2.04             | 19              | 18             |

The page JSON now arrives about 15 ms after the HTML instead of about 190 ms, and the duplicate download is gone. But the viewer's code takes longer than that to run, so first text didn't move beyond noise. Keep the fix for the wasted request; expect no visible change.

## Checks

- `npm test`: 108 pass, including a new test that the HTML preloads the exact page URL the viewer fetches.
- `npm run typecheck`, `npm run lint`, and `npm run format:check` pass.
- Every Markdown file in the fixtures, this repository's specs, and the sampled docs (128 files) was parsed: all 20 that draw Mermaid are caught by `hasMermaid`. A review then found it missed the inline `:mermaid[...]` form, which none of those files use; it now matches that too.
