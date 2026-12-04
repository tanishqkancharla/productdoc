# Productdoc load speed

How fast a product doc opens and becomes usable, measured on 11 real docs that agents wrote in the last three weeks, plus a share link, in product-doc 0.18.0. Fixes 1–3 are built in this checkout but not committed; [Results](06-results.md) has the before and after numbers.

A plain doc opens fast on a laptop: text shows in about 0.6 s through a portal, and in under 0.4 s on the same machine. Three things make docs feel slow:

1. **Live previews served from a dev server.** A page with six `preview` blocks took 21 s to settle on a laptop and 48 s on a phone, and made 845 requests.
2. **Share links.** The first text shows after 2.1–2.5 s on a laptop and 4.6 s on a phone, about 3× slower than the same doc served locally. Two thirds of the code they download is a diagram layout library that only Mermaid diagrams need.
3. **Phones.** Even the simplest doc spends about 1.2 s running the viewer's code on a mid-range phone, before anything shows.

Time until the first heading shows, cold cache, through an Amp portal (laptop) and with a phone's CPU and network:

```html [First text on screen]
<style>
  .chart {
    font:
      13px/1.4 system-ui,
      sans-serif;
    display: grid;
    grid-template-columns: 9rem 1fr;
    gap: 6px 10px;
    align-items: center;
    max-width: 640px;
  }
  .bars {
    display: grid;
    gap: 2px;
  }
  .bar {
    height: 12px;
    border-radius: 3px;
    color: inherit;
    font-size: 11px;
    line-height: 12px;
    padding-left: 4px;
    white-space: nowrap;
  }
  .laptop {
    background: #8ec5ff;
  }
  .phone {
    background: #ffb38a;
  }
  .legend {
    grid-column: 1 / -1;
    display: flex;
    gap: 16px;
    font-size: 12px;
  }
  .legend span::before {
    content: "";
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: -1px;
  }
  .legend .l::before {
    background: #8ec5ff;
  }
  .legend .p::before {
    background: #ffb38a;
  }
  @media (prefers-color-scheme: dark) {
    .laptop {
      background: #2f6db0;
    }
    .phone {
      background: #a8552b;
    }
  }
</style>
<div class="chart">
  <div class="legend">
    <span class="l">Laptop, 20 Mbps</span
    ><span class="p">Phone, 4× slower CPU, 9 Mbps</span>
  </div>
  <div>Plain doc</div>
  <div class="bars">
    <div class="bar laptop" style="width:12%">0.59 s</div>
    <div class="bar phone" style="width:39%">1.97 s</div>
  </div>
  <div>Mermaid doc</div>
  <div class="bars">
    <div class="bar laptop" style="width:14%">0.73 s</div>
    <div class="bar phone" style="width:38%">1.89 s</div>
  </div>
  <div>Diagrams + screenshots</div>
  <div class="bars">
    <div class="bar laptop" style="width:14%">0.72 s</div>
    <div class="bar phone" style="width:44%">2.20 s</div>
  </div>
  <div>Share link</div>
  <div class="bars">
    <div class="bar laptop" style="width:42%">2.08 s</div>
    <div class="bar phone" style="width:93%">4.65 s</div>
  </div>
</div>
```

## Ranked fixes

Ranked by how much time they save, times how many docs they touch, over the effort. Savings marked "about" are estimates from the measurements, not measured after a change.

1. ✅ **Load `preview` blocks only near the screen, and serve previews from a build.** A dev-server preview page went from 21 s to 1.7 s to settle on a laptop, and from 48 s to 3.6 s on a phone. See [Live previews](02-previews.md).
2. ✅ **Make share links load like local docs.** Load the Mermaid renderer (and ELK) only for docs that draw Mermaid, cache hashed files for good, and start the document fetch with the page. A doc without Mermaid downloads 39% less and shows text 24–28% sooner. See [Share links](03-share-links.md).
3. ✅ **Fetch the page's document with the HTML.** The viewer asked for a different URL than it preloaded. It now uses the preload: one request less, but no time saved that we could measure. See [The viewer](01-viewer.md).
4. **Cache screenshots and load them lazily.** A page with 18 screenshots downloads 1.7 MB again on every reload. See [The viewer](01-viewer.md).
5. **Ship less code up front.** The viewer loads 1.55 MB of code (460 KB compressed) for every doc, a quarter of it for diff views most pages don't show. Medium effort. See [The viewer](01-viewer.md).
6. **Lay out `services` diagrams off the main thread.** Layout freezes the page for 0.3 s on a laptop and about 1.2 s on a phone. See [The viewer](01-viewer.md).
7. **Read commit changes faster at start.** A doc with commit `changes` cards takes 1.8–2.6 s to start, running 602 git commands. Only matters for those docs. See [Server start](04-server-start.md).

Not worth work now: switching pages (60–150 ms on a laptop), Mermaid (drawn once on the server and cached), and starting a plain doc (about 0.3 s).

## Pages

- [The viewer](01-viewer.md): where the time goes when a local doc opens, and fixes 3–6.
- [Live previews](02-previews.md): why `preview` and `flow` blocks are the slowest part, and fix 1.
- [Share links](03-share-links.md): why share.productdoc.dev is 3× slower, and fix 2.
- [Server start](04-server-start.md): `serve` and `npx` start-up, and fix 7.
- [How we measured](05-method.md): the docs, the devices, and the raw numbers.
- [Results](06-results.md): before and after numbers for fixes 1–3.
