# Files and inline code

Released in 0.21.0; shared links show HTML once the share site is redeployed. Not everything needs the app. An email draft, a design mock, or a quick component can be a plain file, or written right in the page.

## HTML files

````text
```preview [Launch email]
media/draft/email.html
```
````

A path ending in `.html` is shown as is, as tall as its content. The file's own links, such as `logo.png` next to it, load normally. HTML needs no preview build.

## Inline previews

For a small preview that doesn't deserve its own file, write it in the page and add `preview` after the language:

````text
```tsx preview [Empty inbox]
import { Inbox } from "@/inbox/Inbox";

export default { component: Inbox };
export const Empty = { args: { messages: [] } };
```

```html preview [Unsubscribe page]
<main style="font-family: system-ui; padding: 32px">
  <h1>You're unsubscribed</h1>
  <p>You won't get launch emails anymore.</p>
</main>
```
````

`serve`, `validate`, and `share` write a `tsx preview` fence out as a preview file in an `inline-previews/` folder next to the doc, which git ignores, so the repo's preview build compiles it like any other, and the block shows each of its exports. Imports start from the doc's folder, like every other path in the page. A fence without a default export gets an empty one. An `html preview` fence is shown like an HTML file.

```ts
// What serve does when the page changes
for (const fence of tsxPreviewFences(page)) {
  const file = `inline-previews/${hash(fence.source)}.preview.tsx`;
  write(file, shiftRelativeImports(fence.source)); // the build's watch picks it up
}
removeFilesOfFencesThatWentAway();
```

## On shared links

Shared links show every kind here. `share` uploads the preview build, which already holds the inline `tsx` previews, plus each HTML file, the files beside the doc it links such as its images, and each `html preview` fence. They're served from the doc's own preview address, apart from share.productdoc.dev.

## Keeping them safe

HTML files and `html preview` fences run with a sandbox, so their scripts can't reach the viewer, its other previews, or `serve`'s file routes. `tsx` previews are your repo's code compiled with your app's setup, so locally they get the same access as your app.

## Today's `html` fence

The existing `html` fence draws trusted HTML straight into the page, for custom visuals. It stays as it is. `html preview` is for showing a page in its own frame.
