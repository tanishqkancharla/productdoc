import { useState } from "react";
import { ActivityIndicator, colors, spacing, text } from "maui";
import { style, useStyles } from "purse-styles";
import { devAppOrigin } from "../../parseFence.js";
import { useViewerMode } from "../viewerMode.ts";
import { RunLocally } from "./PreviewFrame.tsx";

/** A fixed window, scrolled inside, since a page from an app or another site is often as tall as the screen. */
const HEIGHT = 560;

/**
 * A web page in a frame. A URL on this machine is the author's running dev app, which `serve` passes through
 * its own address, so the frame loads its path here; another site loads as itself.
 */
export function UrlFrame(props: { url: string; label: string }) {
  const local = useViewerMode() === "local";
  const [loaded, setLoaded] = useState(false);
  const box = useStyles(styles.box);
  const frame = useStyles(styles.frame);
  const overlay = useStyles(styles.overlay);
  const bar = useStyles(styles.bar);
  const link = useStyles(styles.link);
  const notice = useStyles(styles.notice);
  const devApp = devAppOrigin(props.url) !== undefined;
  if (devApp && !local)
    return (
      <div className={notice}>
        This shows the author's running app at {props.url}. To see it live,{" "}
        <RunLocally /> with the app running.
      </div>
    );
  const parsed = new URL(props.url);
  const src = devApp
    ? `${parsed.pathname}${parsed.search}${parsed.hash}`
    : props.url;
  return (
    <>
      <div
        className={box}
        style={{ height: HEIGHT }}
        data-preview-status={loaded ? "ready" : "loading"}
      >
        <iframe
          // oxlint-disable-next-line react/iframe-missing-sandbox -- The author's own app, or a site on its own origin; both need their scripts and storage.
          sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
          loading="lazy"
          src={src}
          title={props.label}
          className={frame}
          style={{ height: HEIGHT }}
          onLoad={() => setLoaded(true)}
        />
        {!loaded && (
          <div className={overlay}>
            <ActivityIndicator />
          </div>
        )}
      </div>
      <div className={bar}>
        <a className={link} href={props.url} target="_blank" rel="noreferrer">
          Open in a new tab
        </a>
      </div>
    </>
  );
}

const styles = {
  box: style({ position: "relative", width: "100%", overflow: "hidden" }),
  frame: style({
    display: "block",
    width: "100%",
    border: 0,
    backgroundColor: "white",
  }),
  overlay: style(spacing.padding({ all: 6 }), {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gray[2],
  }),
  bar: style(
    text({ size: "xs", color: "lowContrast" }),
    spacing.padding({ x: 6, y: 3 }),
    { borderTop: `1px solid ${colors.gray[4]}` },
  ),
  link: style({
    color: "inherit",
    textDecorationLine: "underline",
    textUnderlineOffset: "2px",
  }),
  notice: style(
    text({ size: "sm", color: "lowContrast" }),
    spacing.padding({ all: 6 }),
  ),
};
