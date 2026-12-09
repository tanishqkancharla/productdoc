import { useState, type ReactNode } from "react";
import { colors, spacing, text } from "maui";
import { style, useStyles } from "purse-styles";
import { deploymentUrl } from "../../productdocConfig.js";
import { isHtmlRef, isUrlRef } from "../../parseFence.js";
import { fingerprint, type PreviewStoryInfo } from "../../preview/protocol.js";
import { fenceTitle, pierreShell } from "../pierre.js";
import { useViewerMode } from "../viewerMode.ts";
import {
  storyLabel,
  storyLabelFromId,
  useProductdocConfig,
  usePreviewsSource,
} from "./config.ts";
import { HtmlFrame } from "./HtmlFrame.tsx";
import { PreviewFrame, RunLocally } from "./PreviewFrame.tsx";
import { UrlFrame } from "./UrlFrame.tsx";

/** A `preview` fence: each story or HTML page it lists, live, side by side when they fit. */
export function PreviewBlock(props: {
  stories: string[];
  inlineHtml?: string;
  title: string | undefined;
}) {
  const page = usePreviewPage();
  const local = useViewerMode() === "local";
  const [catalog, setCatalog] = useState<Map<string, PreviewStoryInfo>>();
  const card = useStyles(pierreShell);
  const caption = useStyles(fenceTitle);
  const grid = useStyles(
    styles.grid,
    props.stories.length > 1 && styles.multiple,
  );
  const cell = useStyles(styles.cell);
  const name = useStyles(styles.name);
  const note = useStyles(styles.note);
  // A shared document hosts its HTML previews beside its preview build, as `serve` does locally.
  const hosted = usePreviewsSource().page;
  const htmlSource = (served: string, shared: string) =>
    hosted === undefined ? served : new URL(shared, hosted).href;
  const htmlCell = (key: string, label: string, src: string) => (
    <div key={key} className={cell}>
      <div className={name}>{label}</div>
      {local || hosted !== undefined ? (
        <HtmlFrame src={src} label={label} />
      ) : (
        <Notice>
          HTML previews show when you <RunLocally />.
        </Notice>
      )}
    </div>
  );
  return (
    <figure className={card} data-productdoc-kind="preview">
      {props.title !== undefined && (
        <figcaption className={caption}>{props.title}</figcaption>
      )}
      {props.inlineHtml !== undefined ? (
        <div className={grid}>
          {htmlCell(
            "inline",
            props.title ?? "HTML",
            htmlSource(
              `/__productdoc/inline-html?${new URLSearchParams({ hash: fingerprint(props.inlineHtml) })}`,
              `inline-html/${fingerprint(props.inlineHtml)}.html`,
            ),
          )}
        </div>
      ) : !props.stories.some((line) => isHtmlRef(line) || isUrlRef(line)) &&
        "message" in page ? (
        page.message
      ) : (
        <div className={grid}>
          {props.stories.map((id) => {
            if (isUrlRef(id))
              return (
                <div key={id} className={cell}>
                  <div className={name}>{urlLabel(id)}</div>
                  <UrlFrame url={id} label={urlLabel(id)} />
                </div>
              );
            if (isHtmlRef(id))
              return htmlCell(
                id,
                id.split("/").at(-1) ?? id,
                htmlSource(
                  `/__productdoc/html/${encodedPath(id)}`,
                  `html/${encodedPath(id)}`,
                ),
              );
            const info = catalog?.get(id);
            const label =
              info === undefined ? storyLabelFromId(id) : storyLabel(info.name);
            return (
              <div key={id} className={cell}>
                <div className={name}>{label}</div>
                {"message" in page ? (
                  page.message
                ) : (
                  <PreviewFrame
                    page={page.url}
                    initialPath={[id]}
                    mode="live"
                    lazy
                    maxHeight={560}
                    label={label}
                    onReady={(stories) =>
                      setCatalog(
                        new Map(stories.map((story) => [story.id, story])),
                      )
                    }
                  />
                )}
                {info?.description !== undefined && (
                  <div className={note}>{info.description}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </figure>
  );
}

/** The preview page's URL, or why a block can't show live UI here. */
export function usePreviewPage(): { url: string } | { message: ReactNode } {
  const mode = useViewerMode();
  const { deployment, page } = usePreviewsSource();
  const config = useProductdocConfig();
  if (page !== undefined) return { url: page };
  if (mode !== "local" && (mode !== "github" || deployment === undefined))
    return {
      message: (
        <Notice>
          Live previews show when you <RunLocally />.
        </Notice>
      ),
    };
  if (config === undefined) return { message: <Notice>Loading…</Notice> };
  if ("error" in config)
    return {
      message: <Notice>Can't read config: {config.error}</Notice>,
    };
  if (deployment === undefined) {
    const url = config.config.previews?.local;
    if (url === undefined)
      return {
        message: (
          <Notice>
            Add previews.local to .productdoc/config.json, the URL of the app's
            preview page, such as http://localhost:5173/previews.html.
          </Notice>
        ),
      };
    return { url };
  }
  const template = config.config.previews?.preview;
  if (template === undefined)
    return {
      message: (
        <Notice>
          This repo's .productdoc/config.json has no previews.preview, the URL
          of the preview page on each pull request's deployment. Until it does,
          live previews show when you <RunLocally />.
        </Notice>
      ),
    };
  const url = deploymentUrl(template, deployment);
  if (url instanceof Error)
    return {
      message: (
        <Notice>
          {url.message} Open this spec from its pull request, or <RunLocally />.
        </Notice>
      ),
    };
  return { url };
}

/** `http://localhost:3000/settings` reads "localhost:3000/settings". */
function urlLabel(url: string) {
  const parsed = new URL(url);
  return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
}

function encodedPath(file: string) {
  return file.split("/").map(encodeURIComponent).join("/");
}

function Notice(props: { children: ReactNode }) {
  const className = useStyles(styles.notice);
  return <div className={className}>{props.children}</div>;
}

const styles = {
  grid: style({
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: spacing.value(1),
    backgroundColor: colors.gray[4],
  }),
  multiple: style({
    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
  }),
  cell: style({
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    backgroundColor: colors.gray[1],
  }),
  name: style(
    text({ size: "xs", fontWeight: 500 }),
    spacing.padding({ x: 6, y: 3 }),
    {
      borderBottom: `1px solid ${colors.gray[4]}`,
    },
  ),
  note: style(
    text({ size: "xs", color: "lowContrast" }),
    spacing.padding({ x: 6, y: 3 }),
    { margin: 0, lineHeight: 1.5, borderTop: `1px solid ${colors.gray[4]}` },
  ),
  notice: style(
    text({ size: "sm", color: "lowContrast" }),
    spacing.padding({ all: 6 }),
  ),
};
