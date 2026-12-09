# Productdoc name migration

Single-pass migration from `diffmap` to `productdoc` across user-facing paths, environment variables, documentation, telemetry, CLI errors, local server routes, DOM/CSS names, browser storage, and repository tooling, shipping in `0.25.0`.

- [Scope and compatibility](#scope-and-compatibility): what changes to Productdoc and what stays compatible.
- [Out of scope](#out-of-scope): legacy domains, shared links, and packages left untouched.
- [Verification](#verification): tests, multi-agent simulations, and upgrade checks.

## Scope and compatibility

New users see Productdoc everywhere and create documents in `.productdoc/specs/<name>/`. Repos that already have `.diffmap/specs/` keep writing there so documents and existing preview globs (`../.diffmap/specs/**/*.preview.tsx`) stay together. No command moves or renames a user's files. The package and binary stay `product-doc`.

| Surface          | Behavior                                                                                                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docs and copy    | Update README, CLI help/errors, site copy, packaged guides, and repo guidance to Productdoc and `.productdoc/`. Keep existing `.diffmap/specs/` working in place.                                                                  |
| Repo config      | Read `.productdoc/config.json` then `.diffmap/config.json` at each directory, nearest first. Report invalid new config instead of silently falling back.                                                                           |
| Preview setup    | New setup uses `.productdoc/previews.json` and `.productdoc/`. Keep reading existing `.product-doc/previews.json` and resolve Vite-normalized `./specs/...` globs inside `.productdoc/`. Keep `.productdoc.json` for shared links. |
| Environment      | Add `PRODUCTDOC_TELEMETRY` and `PRODUCTDOC_DEV`; keep `DIFFMAP_TELEMETRY` and `DIFFMAP_DEV` working forever. Either opt-out wins.                                                                                                  |
| Install identity | Read `~/.config/diffmap/telemetry-id` first; never replace an existing ID. New installs write `~/.config/productdoc/telemetry-id`. Keep PostHog attribution and events unchanged.                                                  |
| CLI and errors   | Use CLI error code `PRODUCTDOC` and rename `Diffmap*Error` classes to `Productdoc*Error`. Document the error-name cutover in `TELEMETRY.md`; `reason` codes stay unchanged.                                                        |
| Browser storage  | Migrate `diffmap-comments:`, `diffmap-reviewed:`, and `diffmap-reviewed-previews:` to `productdoc-*` on read, removing the old key only after the new write succeeds and on clear.                                                 |
| Live upgrade     | Serve `/__diffmap/meta` JSON and close `/__diffmap/events` cleanly so open `0.24.0` tabs auto-reload into `0.25.0`. Scan legacy `/tmp/diffmap-<uid>` entries in `product-doc list`.                                                |
| Internal names   | Rename `/__diffmap/*` routes, `data-diffmap-kind`, CSS variables/classes/highlights, reload token, registry paths, config modules, and the repo-management skill to `productdoc`.                                                  |
| Privacy docs     | Rewrite `TELEMETRY.md`, `/docs/migration`, `/privacy`, and the first-run notice for `PRODUCTDOC_TELEMETRY=0`, permanent `DIFFMAP_TELEMETRY=0` support, install-ID fallback, and `Productdoc*Error` telemetry values.               |

```ts [Compatibility rules]
// At each directory, before walking to its parent:
const config = readNewConfig() ?? readOldConfig();
// Invalid new config returns an error instead of falling back.
const installId =
  readOldInstallId() ?? readNewInstallId() ?? createNewInstallId();
const telemetryOff =
  optedOut("PRODUCTDOC_TELEMETRY") ||
  optedOut("DIFFMAP_TELEMETRY") ||
  devMode("PRODUCTDOC_DEV") ||
  devMode("DIFFMAP_DEV") ||
  existingPrivacyOptOut();
```

## Out of scope

- `diffmap.dev`, `www.diffmap.dev`, and existing shared gist or GitHub PR/commit links (`src/gist/`, `src/github/`, `src/landing/`, `src/host/`, `diffmap-changes.json`, `diffmap-files.json`).
- `DIFFMAP_ORIGIN` in legacy gist sharing (`src/share.ts`), which stays separate from `PRODUCTDOC_ORIGIN` (`share.productdoc.dev`).
- `legacy/diffmap` and its redirect notice, and the `skills/generate-diffmap` deprecation stub.
- Existing documents under `.diffmap/specs/`.
- Website tests (none added).

## Verification

1. `npm run check` (semvariant, typecheck, lint, format, 121 tests) and `npm run build` pass, covering config precedence/errors, preview build fallback and Vite-normalized `.productdoc/` globs, install-ID stability, telemetry opt-out precedence, browser storage migration without resurrection, `/__diffmap/meta` open-tab reload compatibility, legacy registry discovery, and `.productdoc/` exclusion from commit summaries.
2. Multi-agent end-to-end simulations against the packed tarball and unmodified npm `product-doc@0.24.0` verified greenfield new-user setup, legacy `.diffmap/specs/` + `.diffmap/config.json` + `.product-doc/previews.json` upgrades, fresh `.productdoc/` and hybrid Vite/Storybook/MSW preview builds, live `0.24.0` to `0.25.0` open-tab auto-reload with comment migration, and cross-version `product-doc list` discovery.
3. Note that `share.productdoc.dev` only updates if `npm run cloud:deploy` is run separately (R0013).
