# One preview block for any UI

Proposed. Step 1, the preview build, is built in this checkout and not released yet; the rest isn't built.

Today a `preview` block can only show Storybook stories from a preview page that each app has to add, with its own config and security header. That page lives on the app's dev server, so it breaks behind Amp portals, and the doc names stories by IDs that are easy to guess wrong.

This proposal makes one `preview` block that shows whatever the author points it at:

````text
```preview [Launch email]
media/Email.preview.tsx#Desktop
media/email.html
http://localhost:3000/settings
https://stripe.com/pricing
```
````

| You write                               | What it is                                            | Who runs it                                                |
| --------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| `media/Email.preview.tsx#Desktop`       | A preview file in Storybook's format, next to the doc | The repo's preview build compiles it; product-doc hosts it |
| `media/email.html`                      | A plain HTML file next to the doc                     | product-doc serves it as is                                |
| A `tsx preview` or `html preview` fence | The same, written inline in the page                  | Same as the file kind                                      |
| `http://localhost:3000/settings`        | A page of the app you already have running            | Your dev server; product-doc shows it from its own address |
| `https://stripe.com/pricing`            | Someone else's site                                   | That site, if it allows framing                            |

## What it feels like

- **For the agent writing the doc:** write a few `.tsx` files in Storybook's format, or point at a file or URL, then run `product-doc serve`. The first agent in a repo looks at how the app builds and writes a small preview build in `.product-doc/`, so later agents skip that step.
- **For the reader:** every block shows live, clickable UI sized to its content, the same on a laptop, behind an Amp portal, or on a shared link.
- **When something's wrong:** the block says what and how to fix it ("No export `Desktp` in Email.preview.tsx. It has Desktop and Phone."), instead of a blank frame.

## Pages

- [Preview files](01-preview-files.md): `.tsx` previews in the doc folder, built by the repo's own preview build and hosted by product-doc, with a Vite walkthrough.
- [Files and inline code](02-files-and-inline.md): HTML files, and previews written inline in the page.
- [URLs](03-urls.md): your running dev app, and other sites.
- [One address for everything](04-one-address.md): why previews break behind portals today, and why this design fixes it.

## What changes in product-doc

1. `serve` becomes the single address for the doc and every preview: it hosts built previews and HTML files itself, and passes a running dev app through for URL previews.
2. product-doc bundles no compiler. A repo-level `.product-doc/previews.json` names a `build` command, and a `watch` one, that write the previews as static files; `PreviewRoute` renders them.
3. Apps stop needing a preview page, a CSP header, or a running dev server. The preview build still uses Storybook's library to compose previews, but no Storybook server or config. product-doc keeps reading `.diffmap/config.json` so existing docs keep working.
4. `validate` runs the build, so a missing export or compile error fails before anyone opens the doc.
5. `share` runs the build and uploads it, so shared docs keep live previews.

## Build order

1. ✅ The preview build contract, hosted by `serve` and checked by `validate`. This removes the portal workaround and the per-app setup. Released in 0.19.0.
2. ✅ Live previews on shared links. Released in 0.20.0.
3. ✅ HTML files and inline previews. Released in 0.21.0.
4. ✅ URLs: your dev app first, then other sites. Released in 0.22.0; `share` swapping dev-app pages for a hosted preview or a preview file is built, not released yet. Sizes are still to come.
