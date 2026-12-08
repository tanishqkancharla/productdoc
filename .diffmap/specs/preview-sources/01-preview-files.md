# Preview files

Built, not released yet; the working example is `fixtures/preview-build/`. To show real UI, the agent writes `.tsx` files next to the doc, in Storybook's format, and names them in a `preview` block. A small preview build in `.product-doc/` compiles them, and `product-doc serve` hosts the result itself. The app's dev server doesn't need to run, the app doesn't change, and product-doc doesn't bundle a compiler: the build is the repo's own tooling, written once by an agent.

## The contract

product-doc asks one thing of a repo: a command that turns the doc's preview files into a folder of static files with a `previews.html` page that renders them.

```ts
// .product-doc/previews.json
type PreviewsConfig = {
  build: string; // writes the static files to $PRODUCT_DOC_OUT
  watch?: string; // the same, rebuilding on every change, for serve
};

// What serve does with it.
await run(config.watch ?? config.build, { env: { PRODUCT_DOC_OUT: outDir } });
host("/__diffmap/previews/", outDir);
// A block frames /__diffmap/previews/previews.html?doc=<spec>&story=<file>#<export>
```

Any bundler works: Vite, esbuild, webpack, or a script. The agent picks whatever compiles the app's components, using the app's own setup as a reference.

## Example: a Vite app

The repo is a Vite app in `apps/web`.

### Once per repo

The first agent that needs previews reads `apps/web/vite.config.ts` and writes four files in `.product-doc/`:

1. **A build config that starts from the app's.** Importing the app's config keeps aliases, CSS, Tailwind, and plugins the same as the app, and in sync when the app changes.

   ```ts [.product-doc/vite.config.ts]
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
         // Build previews.html, not the app's index.html.
         rollupOptions: { input: here("previews.html") },
       },
     }),
   );
   ```

2. **The page,** `.product-doc/previews.html`: an empty `root` div and a script tag for `previews.tsx`.

3. **Its script,** which finds every doc's preview files and renders them with product-doc's renderer. The app's global CSS and providers go in Storybook decorators, as in `.storybook/preview`, so each preview's measured height includes them.

   ```tsx [.product-doc/previews.tsx]
   import { createRoot } from "react-dom/client";
   import { setProjectAnnotations } from "@storybook/react";
   import { PreviewRoute } from "product-doc/preview";
   import { ThemeProvider } from "../apps/web/src/theme";
   import "../apps/web/src/index.css";

   setProjectAnnotations([
     {
       decorators: [
         (Story) => (
           <ThemeProvider>
             <Story />
           </ThemeProvider>
         ),
       ],
     },
   ]);

   // Lazy, so a block loads only its own spec's files.
   const files = import.meta.glob("../.diffmap/specs/**/*.preview.tsx");

   createRoot(document.getElementById("root")!).render(
     <PreviewRoute files={files} />,
   );
   ```

4. **The note product-doc reads.**

   ```json [.product-doc/previews.json]
   {
     "build": "npx vite build --config .product-doc/vite.config.ts",
     "watch": "npx vite build --watch --config .product-doc/vite.config.ts"
   }
   ```

It's committed with the repo, so every later agent and doc reuses it. Vite is already installed for the app, so nothing new is added.

### Every doc after that

1. The agent writes a preview file in the doc's folder:

   ```tsx [.diffmap/specs/launch-email/media/Email.preview.tsx]
   import { Email } from "@/emails/Email";

   export default { title: "Launch email", component: Email };

   export const Desktop = { args: { width: 600 } };
   export const Phone = { args: { width: 375 } };
   ```

2. It names each preview by file and export:

   ````text
   ```preview [Launch email]
   media/Email.preview.tsx#Desktop
   media/Email.preview.tsx#Phone
   ```
   ````

3. `product-doc validate` checks each file and export exists, then runs the build, so a missing export or a compile error fails here, before anyone opens the doc.
4. `product-doc serve` runs the watch command and hosts the output. Saving a preview file rebuilds it and reloads the page; adding a new preview file restarts the watch command, since a bundler's watch mode only follows files it already built.

## Why this beats using the app's dev server

- **Nothing has to be running.** `serve` builds what it needs; there's no dev server to start or port to guess.
- **The app doesn't change.** Everything lives in `.product-doc/`, so there's no preview page in the app to keep out of production.
- **One address, no passthrough.** The previews are files `serve` hosts, so they work behind Amp portals with nothing special.
- **Shared links can stay live (step 2, not built).** `share` would run the build and upload the folder, so a shared doc shows working previews, not snapshots. They're served from a separate, sandboxed address so their code can't touch share.productdoc.dev.
- **Any app.** A Next.js or webpack app gets a Vite (or esbuild) build that copies its aliases and CSS setup, as long as the components can render in a browser. A repo with no frontend yet gets a fresh one for mock components.

## What it costs

- **Rebuilds instead of instant hot reload.** A watch rebuild of only the files that changed takes about a second, not the dev server's near-instant swap.
- **The build can drift from the app's** when it copies settings instead of importing them. Importing the app's config, as above, avoids that where the bundler allows it.
- **Built files include what the code imports.** Before `share` uploads a build, it should check it for environment values the app inlines, as it already checks source files for anything private.

## What product-doc still ships

- **`PreviewRoute`**, the renderer the page imports. Given `files`, it loads only the spec named by `?doc=`, names each preview `<file>#<export>`, and reports its height and errors to the viewer. It still composes previews with Storybook's library, `@storybook/react`, so the build needs that package; no Storybook server or config.
- **Running `build` and `watch`, and hosting the output** in `serve`; running `build` in `validate`.

## Flows

`flow` blocks use preview files by file and export too. Each step after the first runs that export's `play` function, as today.
