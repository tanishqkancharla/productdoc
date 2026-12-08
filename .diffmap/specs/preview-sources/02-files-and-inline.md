# Files and inline code

Proposed. Not everything needs the app. An email draft, a design mock, or a quick component can be a plain file, or written right in the page.

## HTML files

````text
```preview [Launch email]
media/draft/email.html
media/draft/email.html 375x0
```
````

A path ending in `.html` is shown as is. An optional size sets the width to render at; a height of `0` means "as tall as the content". The file's own links, such as `logo.png` next to it, load normally.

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

`serve` writes a `tsx preview` fence out as a preview file in a hidden folder next to the doc, so the repo's preview build compiles it like any other, and the block shows each of its exports. An `html preview` fence is shown like an HTML file. The page shows the live result; the code stays one click away.

## Keeping them safe

HTML files and `html preview` fences run with a sandbox, so their scripts can't reach the viewer, its other previews, or `serve`'s file routes. `tsx` previews are your repo's code compiled with your app's setup, so locally they get the same access as your app.

## Today's `html` fence

The existing `html` fence draws trusted HTML straight into the page, for custom visuals. It stays as it is. `html preview` is for showing a page in its own frame.
