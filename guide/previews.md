# Live previews

A `preview` or `flow` block runs real UI in the spec, from preview files in Storybook's format. Use a `preview` block for a component or a design, with its variants side by side. Use a `flow` block for a journey of several states, or one that branches. Keep screenshots for UI that cannot run without a real backend.

````text
```preview [The log-in screen]
media/LogIn.preview.tsx#Empty
media/LogIn.preview.tsx#WrongPassword
```

```flow [Logging in]
media/LogIn.preview.tsx#Empty
  media/LogIn.preview.tsx#Filled: Fill in email and password
    media/LogIn.preview.tsx#SignedIn: Log in
    media/LogIn.preview.tsx#WrongPassword: Log in with the wrong password
  media/LogIn.preview.tsx#Forgot: Click "Forgot password?"
```
````

Each line names an export of a preview file, by its path from the spec's directory: `media/LogIn.preview.tsx#WrongPassword`. Write preview files beside the spec, such as in `media/`, and name them `*.preview.tsx`. In a `flow`, the first line is the starting state, and each later state is indented two spaces under the state it follows, with the action that leads to it after a colon. List the happy path first: the block's next-step button follows a state's first child.

**HTML and quick variations.** A `preview` block can also list an HTML file beside the spec, such as `media/email.html`, for an email or a page that already exists as HTML. For a few lines of UI that don't need their own file, write the preview in the page: a `tsx preview` fence is a preview file, with each named export as one preview and imports from the spec's directory, and an `html preview` fence shows its HTML. HTML runs in a sandboxed frame with its scripts and forms but no access to the page, and needs no preview build.

````text
```preview [Confirmation email]
media/email.html
```

```tsx preview [Danger button]
import { Button } from "../../../src/ui/Button";

export const Delete = { render: () => <Button tone="danger">Delete project</Button> };
```

```html preview [Unsubscribed]
<p>You're unsubscribed.</p>
```
````

`serve`, `validate`, and `share` write each `tsx preview` fence to the spec's `inline-previews/` folder, which ignores itself in git, so the preview build compiles it like the other preview files. `share` uploads HTML files, the files beside the spec they link, and `html preview` fences, so shared links show them too.

**A running app or another site.** A line can also be a URL. A URL on this machine, such as `http://localhost:3000/settings`, shows the author's running dev app: `serve` passes it through its own address, so it works behind a portal, keeps hot reload, and needs no change to the app. A doc shows one dev app. Any other URL shows that site, if it allows framing. Both show in a fixed window you scroll inside, with a link to open the page in a tab. Prefer preview files for states the reader must see, such as errors and empty screens; a running app shows whatever its local data holds. Shared links can't reach the author's machine, so `share` stops on a dev app's URL. Before sharing, replace each one, choosing from what the repo has:

- **A hosted preview of the app**, such as the branch's preview deployment on Vercel or Netlify, with the same path. Use it when the repo deploys previews, the page loads there without signing in, and the reader can open it. It shows the real app.
- **Otherwise, a preview file.** Render the page's component with fixed data, in a story named for the state the URL showed, and use its export. It works on every shared link.

````text
```preview [Settings]
http://localhost:3000/settings
```
````

becomes one of

````text
```preview [Settings]
https://myapp-git-settings.vercel.app/settings
```

```preview [Settings]
media/Settings.preview.tsx#Default
```
````

Check the result with `serve`, then share.

**Set up the preview build once per repo.** Skip this if the repo already has `.productdoc/previews.json` or `.product-doc/previews.json`. product-doc doesn't compile preview files itself: the repo has a small build of its own in `.productdoc/`, which `serve` runs and hosts, so the app's dev server doesn't need to run and the app doesn't change. Base it on how the app builds, so previews get the app's aliases, CSS, and plugins.

1. Write `.productdoc/previews.json` with the commands `serve` and `validate` run from the repo root. `build` writes static files to the directory in `$PRODUCT_DOC_OUT`, with a `previews.html` at its top; `watch` does the same and rebuilds on every change.

   ```json [.productdoc/previews.json]
   {
     "build": "npx vite build --config .productdoc/vite.config.ts",
     "watch": "npx vite build --watch --config .productdoc/vite.config.ts"
   }
   ```

2. Write the build. Any bundler works; for a Vite app, merge the app's own config, so the build stays in step with it:

   ```ts [.productdoc/vite.config.ts]
   import { fileURLToPath } from "node:url";
   import { defineConfig, mergeConfig } from "vite";
   import app from "../apps/web/vite.config";

   const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));

   export default mergeConfig(
     app,
     defineConfig({
       root: here("."),
       base: "./",
       build: {
         outDir: process.env.PRODUCT_DOC_OUT,
         emptyOutDir: true,
         rollupOptions: { input: here("previews.html") },
       },
     }),
   );
   ```

   For a Next.js or webpack app, write a Vite or esbuild build that copies its path aliases and CSS setup; preview files render in the browser, so use client components. For a repo with no frontend yet, a plain Vite and React build is enough for mock components. Add `@storybook/react` and `storybook` as dev dependencies if the repo lacks them; no Storybook server or config is needed.

3. Write `.productdoc/previews.html`, with a `root` div and a module script for `./previews.tsx`, and the script, which renders the spec's preview files with product-doc's renderer:

   ```tsx [.productdoc/previews.tsx]
   import { createRoot } from "react-dom/client";
   import { setProjectAnnotations } from "@storybook/react";
   import { PreviewRoute } from "product-doc/preview";
   import preview from "../apps/web/.storybook/preview";

   setProjectAnnotations([preview]);
   const files = import.meta.glob("./specs/**/*.preview.tsx");
   createRoot(document.getElementById("root")!).render(
     <PreviewRoute files={files} />,
   );
   ```

   Keep the glob lazy (no `eager`), so each block loads only its spec's files. If the repo keeps documents under `.diffmap/specs/`, glob `"../.diffmap/specs/**/*.preview.tsx"` too (for example, `import.meta.glob(["./specs/**/*.preview.tsx", "../.diffmap/specs/**/*.preview.tsx"])`). Apply the app's global styles, providers, and wrappers through `setProjectAnnotations`, from the project's `.storybook/preview` when it exists, or in `decorators` you write; a wrapper around `PreviewRoute` is left out of each preview's measured height. For screens that call the server, add `msw` and `msw-storybook-addon`, run `npx msw init .productdoc/public`, add `mswLoader` to the `loaders`, and call `initialize({ serviceWorker: { url: "./mockServiceWorker.js" } })`, since `serve` hosts the build under `/__productdoc/previews/`, not at the site's root.

4. Run `npx product-doc@latest validate` on a spec with a preview block: it runs `build` and fails with the build's output when it breaks.

Add a `flows` key to `.productdoc/config.json` only to change a flow's defaults: `"transitions": "render"` draws each state from the start instead of playing the step on the live UI, and `"viewport": { "width": 1280, "height": 800 }` sets the size of the expanded flow.

**Choose the states that matter.** Map where the person starts, what they do, and the success, loading, validation, failure, retry, and permission states that matter to the flow. For built UI, read the component and the screens that use it. For planning unbuilt UI (including greenfield web features or proposed mobile screens), design lightweight mock React components that show each proposed state clearly. Build the mocks from the project's existing design system, components, and tokens, so they look like the product. Mock only the data and the screens that do not exist yet.

**Write the stories.**

- Write preview files in the spec's directory, in Storybook's format: a default export with the component, and named exports with `args` or `render`. To reuse a team's existing story, re-export it with its meta from the preview file, as in `export { default, Empty } from "../../../../src/auth/LogIn.stories"`.
- For built UI, render the real component through its props and the story's fixtures; if it mixes server calls with rendering, propose pulling out a small presentational component rather than copying it. For planned UI that does not exist yet, render clean mock React components and label them as proposed mocks in each story's description.
- Answer every request from the story's `parameters.msw.handlers`, never a live backend: previews must not sign anyone in, charge a card, or change real data. Use fixed values, not timestamps or random content.
- In a flow, each story after the first is one step from the story it is indented under. Its `play` does what the person does next, through `canvas` and `userEvent` from the `play({ canvas, userEvent })` context (never the module-global `userEvent` imported from `storybook/test`, which skips paced typing and leaves states incomplete), and its handlers give the server's answer to that step. Don't repeat the parent's steps: productdoc plays the path for you.
- Reach each state through the controls a person uses: click the real buttons, type one keystroke at a time, open the real menu and pick its item. The app's own transitions, such as a menu opening or a validation message appearing, then play in the preview as they do in the app. Set state directly only when no control reaches it.
- Model events from outside the app, such as an email link or a provider's approval, as their own step with an action, not as buttons added to the UI.
- Write each story's `parameters.docs.description.story` as the state's note: what just happened, what is saved or still pending, and what the person can do next. Mark behavior that does not exist yet as proposed.

**Check before handing back.** Run `npx product-doc@latest validate` on the spec: it checks that each file and export exists and that the build succeeds. Then open the spec with `serve`, which runs `watch` and reloads the blocks after each rebuild; step through every state of each flow, and compare the states with the running app, in light and dark themes and at a narrow width.

**Older setups.** A repo whose `.productdoc/config.json` or `.diffmap/config.json` has `previews.local` and no `.productdoc/previews.json` (or `.product-doc/previews.json`) serves an app's own preview page, and its blocks name Storybook story IDs, such as `auth-log-in--wrong-password`. Keep it working as it is, and use the preview build for new previews. On diffmap.dev, blocks still load `previews.preview` from each pull request's deployment.
