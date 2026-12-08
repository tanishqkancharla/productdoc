# URLs

Built, not released yet: the running dev app and other sites, in a fixed window. Sizes such as `375x800` and the framing check for other sites are still proposed. Sometimes the app is already running, and the best preview is the real page with real data. Write its URL:

````text
```preview [Settings]
http://localhost:3000/settings
http://localhost:3000/settings 375x800
```
````

## Your running dev app

The reader sees the real page, live, clickable, and still signed in to your app. It works on your laptop and behind an Amp portal, because `serve` shows the page from its own address; the reader's browser never has to reach `localhost`.

If the dev server isn't running or the route doesn't exist, the block says "Nothing at localhost:3000/settings. Start your dev server, then retry", so a wrong URL shows right away.

```ts
// serve passes the app's requests through to your dev server.
function route(req: Request) {
  if (req.path.startsWith("/__diffmap/")) return viewer(req);
  // The browser marks a top-level page apart from a page inside a frame,
  // so doc pages and app routes can't collide even with the same path.
  if (req.headers["sec-fetch-dest"] === "document") return docPage(req);
  // The app's pages, scripts, and hot reload. Drop headers that block framing.
  return proxyTo("http://localhost:3000", req, { dropFrameBlocking: true });
}
```

Because the page then shares the viewer's address, the block can measure its height directly; the app needs no changes.

**Limits:**

- One dev app per doc to start. Its scripts ask for paths like `/src/main.tsx` without saying which app they belong to, so two apps on different ports can't share one address yet.
- An app that hardcodes its own `localhost:3000` address, or signs in through an OAuth redirect, may need that address allowed in the app.
- A running app shows whatever state your local data is in. For error, empty, and loading states, use [preview files](01-preview-files.md).

## Other sites

````text
```preview [Pricing pages]
https://stripe.com/pricing 1280x800
```
````

Someone else's site shows in a fixed-size window, scaled to fit, that you scroll inside. Many sites refuse to be framed, and pages that need a login show signed out. `serve` checks once whether the site allows framing; if it doesn't, the block says so. Every site block has an "Open in a new tab" button.

## On shared links

A shared link can't reach anyone's `localhost`, so `share` stops on a dev app's URL and asks the agent to replace it first. The agent picks from what the repo has:

1. **A hosted preview of the app**, such as the branch's preview deployment, with the same path. It shows the real app, so it's the better choice when the repo deploys previews and the page loads there without signing in.
2. **Otherwise, a preview file** that renders the page's component with fixed data. It works on every shared link, through the preview build like any other preview.

```ts
// share, before uploading anything
for (const line of previewLines(doc))
  if (isLocalhost(line))
    throw `${line} is a dev app a shared link can't reach. Use the app's hosted preview, or else a preview file, then share again.`;
```

Other sites need nothing: the reader's browser loads them directly.
