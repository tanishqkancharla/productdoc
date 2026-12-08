import "./site.css";
import "./home.css";
import {
  createWebsiteTelemetry,
  websiteAnalyticsEnabled,
} from "./telemetry.ts";

const art = document.getElementById("hero-art");
if (art instanceof HTMLCanvasElement) {
  void import("./castle.ts").then(({ mountCastle }) => mountCastle(art));
}

if (new URLSearchParams(location.search).has("dial")) {
  void import("./dial.ts").then(({ mountDial }) => mountDial());
}

const prompt = document.getElementById("prompt-snippet");
if (prompt) {
  // Progressive enhancement: the whole page and links already exist without JS.
  void import("./demo.tsx").then(({ mountPrompt }) => mountPrompt(prompt));
}
if (document.querySelector(".story")) {
  void import("./home.ts").then(({ mountHome }) => mountHome());
  void import("./painted.ts").then(({ mountPainted }) => mountPainted());
}
if (document.querySelector(".more")) {
  void import("./glass.ts").then(({ mountGlass }) => mountGlass());
}

// The preview build drops the whole integration, not just its network calls.
if (websiteAnalyticsEnabled) {
  const telemetry = createWebsiteTelemetry({ enabled: true, browser: window });
  telemetry.capture("website_page_view");
  document.querySelectorAll("[data-install-cta]").forEach((link) => {
    link.addEventListener("click", () =>
      telemetry.capture("website_install_cta"),
    );
  });
  const controls = document.querySelector<HTMLElement>(
    "[data-analytics-controls]",
  );
  if (controls) {
    controls.hidden = false;
    const status = controls.querySelector<HTMLElement>("[role=status]");
    const update = () => {
      if (status)
        status.textContent = telemetry.consented()
          ? "Website analytics allowed. You can opt out at any time."
          : "Website analytics off.";
    };
    controls.querySelector("[data-allow]")?.addEventListener("click", () => {
      telemetry.setConsent(true);
      update();
      telemetry.capture("website_page_view");
    });
    controls.querySelector("[data-deny]")?.addEventListener("click", () => {
      telemetry.setConsent(false);
      update();
    });
    update();
  }
}
