import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { setProjectAnnotations, type Decorator } from "@storybook/react";
import { MauiProvider, themeStorageKey } from "maui";
import { PreviewRoute } from "../preview/index.ts";
import "../viewer/styles.css";

// The homepage's preview page: the example app's stories, for the preview block in its documents.
// Each sits centered on the app's own light page, so it reads as the reader's app.
document.documentElement.style.background = "#f6f1e8";
document.body.style.background = "#f6f1e8";

const padded: Decorator = (Story) => (
  <div
    style={{
      boxSizing: "border-box",
      minHeight: "100vh",
      padding: "clamp(10px, 3vw, 24px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "#f6f1e8",
    }}
  >
    <Story />
  </div>
);
setProjectAnnotations([{ decorators: [padded] }]);

const stories = import.meta.glob("./*.stories.tsx", { eager: true });

const root = document.getElementById("root");
if (root === null)
  throw new Error("the preview page's root element is missing");
// The homepage is always dark. Maui reads its theme from storage when it
// mounts, so hand it "dark" for that render, then put the reader's back.
const stored = localStorage.getItem(themeStorageKey);
localStorage.setItem(themeStorageKey, "dark");
flushSync(() =>
  createRoot(root).render(
    <MauiProvider>
      <PreviewRoute stories={stories} />
    </MauiProvider>,
  ),
);
if (stored === null) localStorage.removeItem(themeStorageKey);
else localStorage.setItem(themeStorageKey, stored);
