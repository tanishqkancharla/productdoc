import { renderToStaticMarkup } from "react-dom/server";
import { renderToHtml } from "md4x/napi";
import { renderMermaidSVG } from "beautiful-mermaid";
import { Mark } from "./Mark.tsx";
import { HomeSections } from "./sections.tsx";
import {
  examplePrompt,
  markdownPath,
  origin,
  pages,
  repository,
  skill,
  type Page,
} from "./content.ts";

function Markdown({ source }: { source: string }) {
  return (
    <div
      dangerouslySetInnerHTML={{
        __html: renderToHtml(source, {
          headingIds: true,
          // oxlint-disable-next-line react/no-unstable-nested-components -- md4x calls this synchronous HTML serializer; it is not a mounted component.
          highlighter(code, block) {
            if (block.lang === "mermaid") {
              const svg = renderMermaidSVG(code, {
                transparent: true,
                fg: "var(--ink)",
                bg: "var(--paper)",
                surface: "var(--surface)",
                line: "var(--muted)",
                accent: "var(--green)",
                border: "var(--line)",
                font: "system-ui, sans-serif",
              });
              return `<figure class="diagram" role="img" aria-label="Workflow diagram for this section">${svg}</figure>`;
            }
            if (block.lang === "diff") {
              return renderToStaticMarkup(
                <pre className="prose-diff">
                  <code>
                    {code
                      .trimEnd()
                      .split("\n")
                      .map((line, i) => (
                        <span
                          key={i}
                          className={
                            line.startsWith("+")
                              ? "added"
                              : line.startsWith("-")
                                ? "removed"
                                : undefined
                          }
                        >
                          {line}
                          {"\n"}
                        </span>
                      ))}
                  </code>
                </pre>,
              );
            }
            return undefined;
          },
        }),
      }}
    />
  );
}

function Home({ page }: { page: Page }) {
  return (
    <>
      <header className="hero">
        <canvas id="hero-art" aria-hidden />
        <div className="hero-veil" aria-hidden />
        <div className="hero-content">
          <div className="hero-intro">
            <Markdown source={page.body} />
          </div>
          <div className="prompt" id="prompt-snippet">
            <pre className="prompt-fallback">
              <code>{examplePrompt}</code>
            </pre>
          </div>
        </div>
        <div className="scroll-cue" aria-hidden>
          Scroll
          <svg width="18" height="22" viewBox="0 0 18 22" fill="none">
            <path
              d="M3 2l6 6 6-6M3 9l6 6 6-6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </header>
      <div className="aurora" aria-hidden />
      <HomeSections />
    </>
  );
}

function Site({ page }: { page: Page }) {
  const home = page.path === "/";
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <nav className="nav" aria-label="Main navigation">
        <a className="brand" href="/">
          <Mark size={28} />
          productdoc
        </a>
        <div className="nav-links">
          <a href={skill}>Docs</a>
          <a href={repository}>
            GitHub <span aria-hidden>↗</span>
          </a>
        </div>
      </nav>
      <main id="main" className={home ? "home" : "document-layout"}>
        {home ? (
          <Home page={page} />
        ) : (
          <>
            <aside className="sidebar" aria-label="Documentation">
              <p className="eyebrow">Read the product</p>
              {pages
                .filter((p) => p.path !== "/")
                .map((p) => (
                  <a
                    key={p.path}
                    href={p.path}
                    aria-current={p.path === page.path ? "page" : undefined}
                  >
                    {p.title}
                  </a>
                ))}
            </aside>
            <article className="prose">
              <header>
                <p className="eyebrow">{page.label}</p>
                <div className="formats">
                  <a href={markdownPath(page.path)}>Read Markdown</a>
                  <a href="/llms.txt">Agent index</a>
                </div>
              </header>
              <Markdown source={page.body} />
              {page.path === "/privacy" && (
                <section data-analytics-controls hidden>
                  <h2>Website analytics preference</h2>
                  <p>
                    Optional anonymous page and setup-intent events, as
                    described above.
                  </p>
                  <button data-allow>Allow website analytics</button>{" "}
                  <button data-deny>Turn website analytics off</button>
                  <p role="status" />
                </section>
              )}
            </article>
          </>
        )}
      </main>
      <footer className="footer">
        <div className="footer-top">
          <div className="footer-about">
            <a className="brand" href="/">
              <Mark size={28} />
              productdoc
            </a>
            <p>Build software at the product level.</p>
            <small>Open source · MIT</small>
            <small>© 2026 Productdoc</small>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <div>
              <h2>Product</h2>
              <a href={skill}>Docs</a>
              <a href="/llms.txt">For agents</a>
              <a href={markdownPath(page.path)}>Markdown</a>
            </div>
            <div>
              <h2>Project</h2>
              <a href={repository}>GitHub</a>
              <a href={`${repository}/issues`}>Support</a>
              <a href="/docs/migration">From Diffmap</a>
            </div>
            <div>
              <h2>Legal</h2>
              <a href="/privacy">Privacy</a>
            </div>
          </nav>
        </div>
        <div className="footer-scene" aria-hidden />
      </footer>
    </>
  );
}

export function renderPage(page: Page, template: string) {
  const canonical = `${origin}${page.path}`;
  const meta = renderToStaticMarkup(
    <>
      <title>
        {page.path === "/"
          ? `Productdoc — ${page.title}`
          : `${page.title} · Productdoc`}
      </title>
      <meta name="description" content={page.description} />
      <link rel="canonical" href={canonical} />
      <link
        rel="alternate"
        type="text/markdown"
        href={`${origin}${markdownPath(page.path)}`}
      />
      <link rel="describedby" type="text/plain" href={`${origin}/llms.txt`} />
      <meta property="og:title" content={`${page.title} · Productdoc`} />
      <meta property="og:description" content={page.description} />
      <meta property="og:url" content={canonical} />
      <meta property="og:type" content="website" />
      <meta property="og:image" content={`${origin}/productdoc-social.jpg`} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta
        property="og:image:alt"
        content="Productdoc: Build software at the product level, over an oil painting of a castle at night."
      />
      <meta name="twitter:card" content="summary_large_image" />
    </>,
  );
  return template
    .replace("<!--page-meta-->", meta)
    .replace("<!--page-content-->", renderToStaticMarkup(<Site page={page} />));
}
