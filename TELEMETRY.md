# Telemetry

The productdoc CLI sends anonymous usage events to [PostHog](https://posthog.com) so we can see which commands and viewer features people use and where they run into problems. This file lists everything it sends. Turn it off with `PRODUCTDOC_TELEMETRY=0` (or `false`), `DIFFMAP_TELEMETRY=0` (or `false`), or `DO_NOT_TRACK=1`; it is also off when `CI`, `PRODUCTDOC_DEV=1`, or `DIFFMAP_DEV=1` is set.

Events never include file paths, spec contents, comment text, copied text, error messages, or anything else from your repository. Shared documents on share.productdoc.dev and legacy diffmap.dev links send nothing to PostHog.

## Every event

| Property      | Value                                                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `distinct_id` | A random ID stored in `~/.config/productdoc/telemetry-id` (or under `$XDG_CONFIG_HOME`). Existing installations that already have `~/.config/diffmap/telemetry-id` keep reading that ID so retention stays continuous.    |
| `product`     | Always `product-docs` for this runtime; environment variables and browser input cannot relabel it                                                                                                                         |
| `surface`     | `cli` for command events or `viewer` for actions forwarded by the local viewer; assigned by the CLI, not browser input                                                                                                    |
| `version`     | The productdoc version                                                                                                                                                                                                    |
| `os`, `arch`  | Your OS and CPU architecture                                                                                                                                                                                              |
| `node`        | The Node version                                                                                                                                                                                                          |
| `run_id`      | A random ID made fresh each time productdoc runs, so a command, its result, and the viewer events it forwards can be matched up                                                                                           |
| `invoked_by`  | The coding agent that ran the command: `amp`, `claude-code`, `codex`, `cursor`, `gemini-cli`, `opencode`, `other-agent`, `terminal`, or `unknown`. Read from variables such as `CLAUDECODE`; their values are never sent. |

Productdoc uses the existing PostHog project, event names, and opt-outs. `DIFFMAP_TELEMETRY=0` (and `false`) and `DIFFMAP_DEV=1` keep working permanently alongside `PRODUCTDOC_TELEMETRY` and `PRODUCTDOC_DEV`, and an existing `~/.config/diffmap/telemetry-id` is always read first so existing identity and privacy choices survive migration. This runtime always identifies as `product-docs`, including forwarded viewer events; no environment marker is needed. Existing published Diffmap releases are unchanged, and historical events without the product property remain legacy/unattributed rather than being retroactively relabeled.

This identifies runtime usage, not proof of skill installation, automatic activation, document completion, or reader comprehension. Historical events without these properties remain unattributed. Website reporting and browser-to-CLI identity linking are not collected.

## CLI events

| Event          | When                           | Properties                                                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command_run`  | Any command runs               | `command`: `serve`, `validate`, `share`, `login`, `logout`, `guide`, `list`, or `update`                                                                                                                                                                                                                                                  |
| `serve_result` | `serve` has started or failed  | `ok`; on failure, `error`: the error's type, such as `ProductdocFileError` (earlier releases sent `DiffmapFileError`), and `reason`: a code for what went wrong (see below); on success, `pages`: how many pages the spec has, and `references` and `fence_<kind>` (such as `fence_mermaid`): how many of each its pages use              |
| `share_result` | `share` has finished or failed | `operation`: `share` or `stop`, and `ok`; on failure, `error`: the error's type, such as `ProductdocRequestError` or `ProductdocShareError` (earlier releases sent `DiffmapShareError`), and `reason`: a code for what went wrong (see below); on a successful `share`, `pages` and `media`: how many pages and media files were uploaded |

## Viewer events

While `serve` runs, the local viewer reports these to its own `serve` process, which sends them with the CLI's ID and opt-outs. The page itself contacts no other site, and `serve` drops any event or value not listed here.

| Event              | When                                                                          | Properties                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `viewer_opened`    | The page first loads (reloads after edits are not counted)                    | `seconds_after_serve`                                                                                                                      |
| `viewer_engaged`   | Once per page load: visible for 30 s in total, or scrolled past half the spec | `trigger`: `time` or `scroll`                                                                                                              |
| `comment_added`    | A comment is saved                                                            | `target`: `text` (prose) or `lines` (code)                                                                                                 |
| `comments_copied`  | Copy comments is pressed                                                      |                                                                                                                                            |
| `code_copied`      | A code block's Copy is pressed                                                |                                                                                                                                            |
| `diff_opened`      | The Diff panel opens                                                          |                                                                                                                                            |
| `reference_opened` | A code reference or annotation in the spec is clicked                         |                                                                                                                                            |
| `file_reviewed`    | A file is marked reviewed in the Diff panel                                   |                                                                                                                                            |
| `range_changed`    | The Diff panel switches to other commits                                      |                                                                                                                                            |
| `diagram_used`     | A service diagram is played, or a Mermaid diagram opens full screen           | `action`: `play` or `fullscreen`                                                                                                           |
| `viewer_error`     | Something fails to load                                                       | `kind`: `document` (the spec stopped parsing), `source` (a reference was not found), `excerpt`, or `changes`; `reason`: a code (see below) |
| `server_closed`    | Close server is pressed                                                       |                                                                                                                                            |

## Failure reasons

`reason` is always one of these codes, listed in `failureReasons` in [`src/errors.ts`](src/errors.ts). The error's message, which can hold paths or spec text, is never sent. While error class names migrated from `Diffmap*Error` to `Productdoc*Error`, all `reason` codes remain unchanged for continuity across releases.

| Codes                                                                                                                                                                   | What went wrong                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `not_found`, `no_access`, `read_failed`                                                                                                                                 | The spec couldn't be read                                                   |
| `spec_is_file`, `no_readme`, `page_unnumbered`, `page_url_clash`                                                                                                        | The spec folder's layout is wrong                                           |
| `markdown`, `gallery`, `services`, `mermaid`                                                                                                                            | That block didn't parse                                                     |
| `removed_fence`, `code_notes`, `preview_story`, `flow`, `changes_rev`, `changes_duplicate`, `mermaid_reference`, `reference_syntax`, `symbol_with_commit`, `line_range` | A fence, note, or reference in the spec is invalid                          |
| `bad_rev`, `commit_missing`, `git_missing`, `git_failed`, `file_missing_at_rev`, `binary_at_rev`, `line_past_end`, `changes_file_unchanged`, `path_escapes`             | A commit or file the spec names doesn't match the repository, or git failed |
| `viewer_not_built`, `port_in_use`, `listen_failed`, `registry`, `no_page`, `preview_build`                                                                              | The server couldn't start, or the page doesn't exist                        |
| `not_allowed`, `unauthenticated`, `rate_limited`, `request_failed`, `auth_cancelled`, `auth_expired`, `auth_failed`                                                     | Sharing sign-in or upload was rejected or failed on productdoc.dev          |
| `not_shared`, `dev_app_preview`, `missing_media`, `privacy_blocked`, `too_large`                                                                                        | Sharing stopped locally before uploading or stopping a link                 |
| `unreachable`                                                                                                                                                           | The viewer couldn't reach `serve`, or the CLI couldn't reach productdoc.dev |
| `other`                                                                                                                                                                 | Anything else; `source` and `excerpt` errors always send this for now       |

The CLI events are sent from [`src/telemetry.ts`](src/telemetry.ts) and [`src/cli.ts`](src/cli.ts); the viewer events are listed in `viewerEventSchema` in [`src/serve.ts`](src/serve.ts).
