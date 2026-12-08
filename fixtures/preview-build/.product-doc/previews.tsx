import { createRoot } from "react-dom/client";
import { setProjectAnnotations } from "@storybook/react";
import { PreviewRoute } from "product-doc/preview";
import "../../previews-app/src/app.css";

// Wrappers go in decorators, not around PreviewRoute, so each preview's measured height includes them.
setProjectAnnotations([
  {
    decorators: [
      (Story) => (
        <div className="acme">
          <Story />
        </div>
      ),
    ],
  },
]);

// Lazy, so a preview loads only its own spec's files.
const files = import.meta.glob("../.diffmap/specs/**/*.preview.tsx");

createRoot(document.getElementById("root")!).render(
  <PreviewRoute files={files} />,
);
