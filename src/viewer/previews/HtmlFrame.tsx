import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, colors, spacing } from "maui";
import { style, useStyles } from "purse-styles";

/**
 * An HTML preview: a page `serve` sends with a sandbox policy, so it runs as an opaque origin apart
 * from the viewer. It can't be measured from here, so the script `serve` adds to it reports its size.
 */
export function HtmlFrame(props: { src: string; label: string }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow) return;
      // SAFETY: only the size script posts to the viewer; other shapes are ignored.
      const message = event.data as { type?: unknown; height?: unknown };
      if (
        message?.type === "preview-size" &&
        typeof message.height === "number"
      )
        setHeight(Math.max(1, Math.ceil(message.height)));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const box = useStyles(styles.box);
  const frame = useStyles(styles.frame);
  const overlay = useStyles(styles.overlay);
  const shown = height ?? 160;
  return (
    <div
      className={box}
      style={{ height: shown }}
      data-preview-status={height === undefined ? "loading" : "ready"}
    >
      <iframe
        ref={iframe}
        // oxlint-disable-next-line react/iframe-missing-sandbox -- Scripts only, without allow-same-origin: the page can't reach the viewer or serve's routes.
        sandbox="allow-scripts allow-forms"
        loading="lazy"
        src={props.src}
        title={props.label}
        className={frame}
        style={{ height: shown }}
      />
      {height === undefined && (
        <div className={overlay}>
          <ActivityIndicator />
        </div>
      )}
    </div>
  );
}

const styles = {
  box: style({
    position: "relative",
    width: "100%",
    overflow: "hidden",
    transition: "height 160ms ease-out",
  }),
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
};
