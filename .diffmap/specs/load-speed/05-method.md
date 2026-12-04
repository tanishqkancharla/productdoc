# How we measured

## The docs

11 docs that agents wrote between Nov 12 and Dec 3, 2026, from threads across four projects (this repository, a sync engine, a design system, and a mobile app plan), plus one public share link.

| Doc                          | Pages | What it has                                             |
| ---------------------------- | ----- | ------------------------------------------------------- |
| Client DX comparison         | 7     | `services`, `html`, code                                |
| Mobile companion plan        | 6     | 4 `preview`, 3 `flow`, 4 `services`, built preview page |
| Color usage                  | 8     | 13 screenshots, `preview`, `html`, code                 |
| Sync engine refactor         | 5     | 2 `mermaid`, 2 `services`, 22 code blocks, `changes`    |
| Agent readiness              | 6     | `callstack`, `changes`, code                            |
| Typography                   | 4     | 4 `preview`, `callstack`                                |
| Homepage tabs                | 2     | `preview`, 2 `flow` (server start only)                 |
| Product-doc skill            | 17    | code, `changes`                                         |
| Service state shapes         | 5     | 10 `services`, 24 screenshots (3.5 MB)                  |
| UI previews                  | 8     | 19 `preview`/`flow`, screenshots, commit `changes`      |
| Multi-page specs             | 8     | 9 commit `changes` cards                                |
| Share link (website example) | —     | served from share.productdoc.dev                        |

## The setup

- product-doc 0.18.0 from npm, `serve` started from each doc's repository root.
- Headless Chrome 158 driven over the DevTools protocol, fresh profile for each cold load, then a reload in the same profile for the warm load, then a click on the first page link.
- **Laptop:** 1280×800, 20 Mbps down, 40 ms added latency, full CPU.
- **Phone:** 390×844 at 3×, touch, 9 Mbps down, 80 ms added latency, CPU slowed 4×.
- **Portal runs** went through Amp portals, which compress responses as a real reader's browser would. Preview runs went to `127.0.0.1`, which does not compress.
- "First text" is when the page's first heading has text. "Settled" is when the network has been quiet for 0.5 s. "Main thread busy" is Chrome's script time.
- Bundle contents come from a source-map build of this checkout, which matches 0.18.0's file sizes.

## Raw numbers, through a portal

Cold, then warm. Seconds.

| Doc                                             | Laptop first text | Laptop settled | Phone first text | Phone settled | Downloaded |
| ----------------------------------------------- | ----------------- | -------------- | ---------------- | ------------- | ---------- |
| Client DX                                       | 0.59 / 0.34       | 0.80 / 0.37    | 1.97 / 1.51      | 2.60 / 1.76   | 590 KB     |
| Sync engine (Mermaid)                           | 0.73 / 0.37       | 0.80 / 0.40    | 1.89 / 1.49      | 2.16 / 1.69   | 533 KB     |
| Product-doc skill (17 pages)                    | 0.67 / 0.36       | 0.98 / 0.44    | 1.96 / 1.59      | 2.73 / 1.97   | 652 KB     |
| Color usage (screenshots)                       | 0.63 / 0.37       | 0.91 / 0.42    | 1.80 / 1.48      | 2.48 / 1.75   | 1.07 MB    |
| Service state shapes (`services` + screenshots) | 0.72 / 0.45       | 1.87 / 0.80    | 2.20 / 1.83      | 4.90 / 3.59   | 3.05 MB    |
| Share link                                      | 2.08 / 0.50       | 2.31 / 0.68    | 4.65 / 1.44      | 5.23 / 1.82   | 1.21 MB    |

Page switches: 0.09–0.15 s on a laptop, 0.25–0.48 s on a phone.

## Limits

- One run per cell, so treat differences under about 0.1 s as noise.
- The share link is the website's public example doc, the only share link found in recent threads.
- Throttling simulates a device; it is not a real phone.
- Savings marked "estimate" were not measured after a change. Fixes 1–3 were measured afterwards; see [Results](06-results.md).
