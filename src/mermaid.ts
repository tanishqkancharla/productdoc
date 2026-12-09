import * as errore from "errore";
import { ProductdocMermaidError } from "./errors.js";
import { THEME_SLOTS } from "./mermaidTheme.js";

type RenderMermaidSVG = typeof import("beautiful-mermaid").renderMermaidSVG;
let render: RenderMermaidSVG | undefined;

/**
 * Loads the Mermaid renderer. It bundles ELK (1.4 MB of script), so pages
 * that parse in the browser load it only for a document with a Mermaid block.
 */
export async function loadMermaid() {
  render ??= (await import("beautiful-mermaid")).renderMermaidSVG;
}

/** Whether parsing `sources` draws a Mermaid diagram (a ```mermaid fence, a ::mermaid block, or an inline :mermaid[...]), and so needs loadMermaid first. */
export function hasMermaid(sources: string[]) {
  // Loose on purpose: a false match only downloads the renderer, while a miss fails the diagram.
  return sources.some((source) =>
    /(`{3,}|~{3,}|:)[ \t]*mermaid\b/.test(source),
  );
}

// Node has nothing to download, so it loads the renderer up front and parsing stays synchronous.
if (globalThis.process?.versions?.node !== undefined) await loadMermaid();

function mermaidReason(cause: unknown) {
  if (cause instanceof Error && cause.message !== "") return cause.message;
  return "unknown error";
}

export function parseMermaidDiagram(input: {
  source: string;
  path: string;
  where: string;
}) {
  return errore.try({
    try: () => {
      if (render === undefined)
        throw new Error("the Mermaid renderer is not loaded yet");
      return render(input.source, { ...THEME_SLOTS, transparent: true });
    },
    catch: (cause) =>
      new ProductdocMermaidError({
        path: input.path,
        where: input.where,
        reason: mermaidReason(cause),
        cause,
      }),
  });
}
