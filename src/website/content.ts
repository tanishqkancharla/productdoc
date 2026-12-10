export const origin = "https://productdoc.dev";
export const repository = "https://github.com/tanishqkancharla/productdoc";
export const skill = `${repository}/blob/main/skills/generate-product-doc/SKILL.md`;

export const examplePrompt =
  "Install the generate-product-doc skill from tanishqkancharla/productdoc, then use it to explain how this project works.";

export type Page = {
  path: string;
  title: string;
  description: string;
  label: string;
  body: string;
};

/** Public acquisition paths; the skill and runtime are installed separately. */
export const releaseStatus =
  "The product-doc CLI is available on npm, and generate-product-doc is available from the public GitHub repository. Install the skill into your coding agent; it reads the CLI guide before creating a document.";

export const pages: Page[] = [
  {
    path: "/",
    title: "Build software at the product level",
    description:
      "Productdoc helps you plan and build software by creating interactive, visual documents.",
    label: "A shared understanding, before another line of code",
    body: `# Build software at *the product level*

Productdoc helps you plan and build software by creating interactive, visual documents.
`,
  },
  {
    path: "/docs/quickstart",
    title: "Your first Productdoc document",
    description:
      "Install generate-product-doc, load its CLI guide, and explain, plan, or review your first document.",
    label: "Quickstart · Get started",
    body: `# Your first Productdoc document

${releaseStatus}

## What you will need

A coding agent with access to your repository and shell, Git, Node.js 22 or newer, npm, and a browser. Amp is the initial onboarding target. You do not need a separate Diffmap runtime.

## Ask your agent to install and use the skill

From your project, give your agent this prompt:

\`\`\`text
${examplePrompt}
\`\`\`

Or install the skill yourself from the project directory, selecting your coding agent when prompted:

\`\`\`sh
npx skills add tanishqkancharla/productdoc --skill generate-product-doc
\`\`\`

For a non-interactive Amp installation, add --agent amp --yes. Then ask your agent to use generate-product-doc. If the current session does not discover the new skill, reload its skills or start a new session before continuing.

Installing the skill adds authoring instructions to your agent. The skill tells the agent to install the CLI once with npm i -g product-doc, then run product-doc guide, which prints instructions that match the installed viewer. Installing the CLI alone does not install the skill.

[Install, update, and remove](/docs/install)

## Ask a question worth documenting

Try “Use generate-product-doc to explain how sign-in works,” “Use generate-product-doc to plan this workflow in small changes,” or “Use generate-product-doc to review this branch and explain why it changed.” Give the agent the reader’s question and constraints, not just a list of files.

The agent loads the installed skill and CLI guide, inspects the repository, writes a cover and numbered Markdown pages in .productdoc/specs/, validates the document, and opens a local preview. A plan uses one small independent or commit-sized change per page.

## Read, question, revise

Open the preview. Follow the explanation before drilling into code. Highlight a passage or code lines, comment, and choose Copy comments. Paste that feedback to the agent so it can revise the document. Comments remain browser-local; copying is the handoff.

## Working from a source checkout

Contributors can run the checkout’s CLI to test changes that are not in the published package yet:

\`\`\`sh
npm run cli -- guide
npm run cli -- validate .productdoc/specs/my-document/
npm run cli -- serve .productdoc/specs/my-document/
\`\`\`

These are checkout commands, not public installation instructions. Use the guide emitted by your runtime; the older published Diffmap guide is not a substitute for the successor guide.

[Troubleshooting](/docs/troubleshooting)
`,
  },
  {
    path: "/docs/install",
    title: "Install, update, and remove",
    description:
      "Install the authoring skill, acquire the CLI, and update or remove each independently.",
    label: "Documentation · Availability",
    body: `# Install, update, and remove

${releaseStatus}

## Install

From your project directory, install the public authoring skill and select your coding agent:

\`\`\`sh
npx skills add tanishqkancharla/productdoc --skill generate-product-doc
\`\`\`

For Amp without prompts, append --agent amp --yes. The skill is installed for your project unless you choose a global installation. Load generate-product-doc in your agent after installation; reload skills or start a new session if it is not discovered yet.

The skill’s first step installs the public CLI and loads its guide:

\`\`\`sh
npm i -g product-doc
product-doc guide
\`\`\`

These are separate steps: the skills installer makes the authoring skill available to your agent; npm installs the product-doc CLI on your machine. Neither requires installing the old Diffmap package. Git, npm and Node.js 22 or newer are required.

## Update

Update the skill from the same project or global scope in which you installed it:

\`\`\`sh
npx skills update generate-product-doc
\`\`\`

The skill reads the guide from the installed CLI, and nothing updates the CLI on its own. Run product-doc update to install the newest release with the package manager that installed it. Restart an existing viewer after updating its runtime.

## Remove

Remove the skill from the same scope and agent in which you installed it, for example npx skills remove generate-product-doc --agent amp for a project-local Amp install. Add --global only if it was installed globally.

Remove the CLI with npm uninstall -g product-doc. Keep repository documents and existing Diffmap configuration; removing a skill does not require deleting them.

[Migration notes](/docs/migration) · [Report an installation problem](${repository}/issues)
`,
  },
  {
    path: "/docs/migration",
    title: "Coming from Diffmap",
    description:
      "Switch from Diffmap to Productdoc and keep your documents, shared links, and settings.",
    label: "Documentation · Migration",
    body: `# Coming from Diffmap

Diffmap is deprecated. Use Productdoc instead. It is the same tool under a new name, and it also explains existing systems and plans future work.

## Switch over

1. Remove the old skill: npx skills remove generate-diffmap
2. Install the new one: npx skills add tanishqkancharla/productdoc --skill generate-product-doc
3. Ask your agent for a document as before. The skill has it install the product-doc CLI and run product-doc guide.

## What stays put

Keep existing documents in .diffmap/specs/, repository settings in .diffmap/config.json, and preview builds in .product-doc/previews.json; Productdoc reads them as they are and never moves your files. New repositories use .productdoc/specs/, .productdoc/config.json, and .productdoc/previews.json. Shared diffmap.dev links keep opening their documents. DIFFMAP_TELEMETRY=0 and ~/.config/diffmap/telemetry-id still apply alongside PRODUCTDOC_TELEMETRY=0 and ~/.config/productdoc/telemetry-id, so your privacy choices and install identity carry over. Existing browser comments and review marks migrate automatically on first open.

## What happens to diffmap

The last diffmap release, 0.14.0, prints a notice instead of running. It asks your agent to tell you and offer this switch. npm also marks every diffmap version as deprecated.

[Check release status](/docs/install) · [Privacy](/privacy)
`,
  },
  {
    path: "/docs/troubleshooting",
    title: "Troubleshooting and feedback",
    description:
      "Recover from document, preview, sharing, and feedback problems.",
    label: "Documentation · Support",
    body: `# Troubleshooting and feedback

## The agent cannot find the skill or CLI

The authoring skill and runtime are separate. Install generate-product-doc from tanishqkancharla/productdoc using npx skills add, then reload your agent’s skill list or start a new session if necessary. Installing the CLI alone does not install the skill.

Check Node.js is version 22 or newer and that Git and npm can reach GitHub and the npm registry. If the product-doc command is not found, run npm i -g product-doc. If the guide looks out of date, run product-doc update. Use the successor’s guide rather than substituting the legacy Diffmap guide. If a skill is listed but not being used, explicitly ask the agent to load generate-product-doc; scanner discovery alone does not prove that it loaded the skill.

## A document does not validate

Pass its directory, not a single page. Include README.md and number the remaining Markdown pages. Use the installed runtime’s guide and validate command; errors should identify the page to fix. Do not fabricate commit references for work that is still uncommitted.

## Feedback did not reach the author

Comments stay in the reader’s browser. Choose Copy comments, then paste them to the agent. Another browser or device will not automatically see them.

## Sharing is refused or fails

Sharing to share.productdoc.dev is in beta and open by invitation. If share says it isn’t open to your account, ask for access: comment on [GitHub issue #63](${repository}/issues/63) or DM [@tanishqk on X](https://x.com/tanishqk).

Share stops before uploading a file that looks like a secret or is gitignored, and names the file. Check that it holds nothing private, then pass --allow for that file. A file over the size limit is also named; make it smaller and share again.

Anyone with the link can read the document, its media, and the source files it shows.

## Still blocked?

[Search existing issues or report a problem](${repository}/issues). Include the command, version, expected behavior, and a minimal public-safe example. Leave out private source, tokens, and unlisted document URLs.
`,
  },
  {
    path: "/privacy",
    title: "Privacy, without a joined funnel",
    description:
      "What the website may measure, how to opt out, and how it stays separate from CLI usage.",
    label: "Privacy · Website and runtime boundaries",
    body: `# Privacy, without a joined funnel

## This website preview

Website analytics collection is disabled in this preview. It does not load Vercel analytics or a PostHog SDK on documentation pages. Reading HTML, Markdown, or llms.txt does not require executing analytics.

## Prepared website measurement

The local implementation is limited to page views and the primary install CTA action, in the existing PostHog project with product=product-docs and surface=website. Live ingestion requires a separately approved rollout. Collection requires opt-in, honors Do Not Track and Global Privacy Control, and has no autocapture or session replay.

Only an allowlisted public page identifier and action are eligible. No query strings, fragments, referrers, document contents, copied text, repository paths, or CLI identifiers are included. A random browser-session identifier is separate from the CLI’s installation identifier. Known automated browsers and bot user agents are excluded on a best-effort basis, not treated as reliably detected humans.

## Intent is not installation

Opening setup instructions or copying a command does not establish installation. Website intent and CLI usage must be reported separately, not joined into a person-level conversion funnel.

## The runtime and shared reader

Productdoc honors PRODUCTDOC_TELEMETRY=0 (or false), DIFFMAP_TELEMETRY=0 (or false), DO_NOT_TRACK=1, CI, PRODUCTDOC_DEV=1, and DIFFMAP_DEV=1 opt-outs. Fresh installations store a random install ID in ~/.config/productdoc/telemetry-id, while existing installations keep reading ~/.config/diffmap/telemetry-id so privacy choices and install identity carry over. Shared documents on share.productdoc.dev and legacy diffmap.dev links send nothing to PostHog. Unlisted shared documents are not private. Reader comments are browser-local until copied.

[Read the runtime telemetry policy](${repository}/blob/main/TELEMETRY.md) · [Ask a privacy question](${repository}/issues)
`,
  },
];

export function markdownPath(path: string) {
  return path === "/" ? "/index.md" : `${path}.md`;
}
