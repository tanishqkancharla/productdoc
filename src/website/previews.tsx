import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { setProjectAnnotations, type Decorator } from "@storybook/react";
import { MauiProvider, themeStorageKey } from "maui";
import { PreviewRoute } from "../preview/index.ts";
import "../viewer/styles.css";

// The homepage's preview page: the example app's stories, for the preview block in its documents.
// Centered in the preview's frame, which is as wide as the document column.
const padded: Decorator = (Story) => (
  <div style={{ padding: 16, display: "flex", justifyContent: "center" }}>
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
