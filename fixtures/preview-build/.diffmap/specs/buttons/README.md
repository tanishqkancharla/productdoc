# Buttons

The app's button, from a preview file beside this page, built by the repo's `.product-doc/` preview build and hosted by `serve`.

```preview [Save button]
media/Button.preview.tsx#Primary
media/Button.preview.tsx#Pending
```

```preview [Reused]
media/Reused.preview.tsx#Alerts
```

The confirmation email, from an HTML file beside this page:

```preview [Saved email]
media/saved-email.html
```

```html preview [Unsubscribed]
<main style="font-family: system-ui; padding: 24px">
  <h2 style="margin: 0 0 8px">You're unsubscribed</h2>
  <p style="margin: 0">You won't get save reminders anymore.</p>
</main>
```

A quick variation, written in the page:

```tsx preview [Danger]
import { Button } from "../../../../previews-app/src/ui";

export const Delete = {
  render: () => <Button primary>Delete project</Button>,
};
```
