# One address for everything

Today's previews break behind Amp portals, and the Stargazer email doc needed a workaround. This page explains why, and why the new design doesn't need one.

## Why previews break today

The viewer (`product-doc serve`) and the app's preview page each run on their own server, so behind Amp each gets its own portal, on a different address. Three things then block the frame:

1. **The preview page ignores the viewer.** It only answers viewers on `http://localhost`, `http://127.0.0.1`, or `https://www.diffmap.dev` ([[src/preview/protocol.ts#isViewerOrigin]]).
2. **The page's security header forbids the frame.** Apps send `previewFrameAncestors`, which lists the same three addresses ([[src/preview/protocol.ts#previewFrameAncestors]]).
3. **Amp adds its own rule to every portal**, so one portal can't frame another. product-doc can't change this.

```mermaid [Today: two addresses, the frame is blocked]
flowchart LR
  B["Reader's browser"] --> V["Portal A: product-doc serve"]
  V -. "frame blocked" .-> P["Portal B: app's preview page"]
```

## What the workaround did

It put the viewer and the preview page on one address by hand: the app's Vite served the preview page and passed every other request to `serve`. A Vite plugin patched product-doc's address check as it loaded, the security header gained `*.onamp.dev`, and the doc got its own config file. That's five manual steps for one doc.

## Why the new design doesn't need it

In the new design, `serve` is the one address for everything the doc shows. It serves the doc, the built previews, and HTML files, and passes a running dev app through for URL previews. The reader's browser only ever talks to one address, so none of the three blockers apply.

```mermaid [New: one address]
flowchart LR
  B["Reader's browser"] --> S["One portal: product-doc serve"]
  S --> D["The doc"]
  S --> P["Built previews, from .product-doc's build"]
  S --> F["HTML files"]
  S --> A["Your running dev app, passed through"]
```

Other sites are still a different address, but they never need to talk to the viewer, so they aren't blocked by Amp.

## What this costs

- Previews and your dev app run on the viewer's address, so their code could read the viewer's page. It's your own repo's code on your own machine, as with the workaround. Files and inline HTML stay sandboxed.
- The address check and `previewFrameAncestors` stay only for the old mode, where an app keeps its own preview page.
- On shared links, built previews are served from a separate address from the share site, so a doc's code can't touch share.productdoc.dev.
