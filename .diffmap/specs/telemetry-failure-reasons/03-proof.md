# Proof

Built and checked locally; not committed or released yet. Every run below used the built CLI (`bin.js`) with a small `--import` hook that replaces the PostHog request and prints its body instead, so nothing reached PostHog.

## Startup failures

One broken spec per common reason. Each run sends a `command_run` and a `serve_result` that share a `run_id`, and every run gets a new one.

| Spec                                           | `error`             | `reason`           |
| ---------------------------------------------- | ------------------- | ------------------ |
| Folder doesn't exist                           | `DiffmapFileError`  | `not_found`        |
| `README.md` passed instead of its folder       | `DiffmapSpecError`  | `spec_is_file`     |
| Folder with no `README.md`                     | `DiffmapSpecError`  | `no_readme`        |
| Call stack row `[[src/app.ts#L5-]]`            | `DiffmapSpecError`  | `reference_syntax` |
| `source-diff` fence                            | `DiffmapSpecError`  | `removed_fence`    |
| `[[src/app.ts#L5-L2]]`                         | `DiffmapSpecError`  | `line_range`       |
| `changes` fence naming a commit the repo lacks | `DiffmapGitError`   | `commit_missing`   |
| `--port` already taken                         | `DiffmapServeError` | `port_in_use`      |

The table also shows why `reason` matters. Most annotation mistakes reach telemetry as `DiffmapSpecError`, because [[src/readSpec.ts#parseSpec]] wraps them. Today they all look the same. Now the wrapper keeps the page error's code.

A full failed run, as PostHog would get it:

```json
{"event":"command_run","distinct_id":"532d99dd-…","properties":{"command":"serve","run_id":"cff9234b-6fd9-4597-a7f7-ae45b1435433","product":"product-docs","surface":"cli","version":"0.17.2","os":"linux","arch":"x64","node":"v26.13.1","invoked_by":"amp"}}
{"event":"serve_result","distinct_id":"532d99dd-…","properties":{"ok":false,"error":"DiffmapSpecError","reason":"line_range","run_id":"cff9234b-6fd9-4597-a7f7-ae45b1435433","product":"product-docs","surface":"cli","version":"0.17.2","os":"linux","arch":"x64","node":"v26.13.1","invoked_by":"amp"}}
```

A search of these bodies for the temp path, the file name and the error message found 0 matches.

## Opt-outs

The bad-reference run repeated with `DO_NOT_TRACK=1`, `DIFFMAP_TELEMETRY=0`, `DIFFMAP_TELEMETRY=false`, `CI=1` and `DIFFMAP_DEV=1` sent nothing in all five cases.

## Viewer errors

A spec was served in a git repo and opened in a browser. Then its page was edited twice, and a made-up reason was posted by hand:

1. The `changes` fence now names a commit the repo lacks. The Diff panel shows "Commit deadbeefdeadbeef is not in this repository." The run sends `viewer_error` with `kind: "changes"` and `reason: "commit_missing"`.
2. The page gets `[[a.ts#L5-L2]]`. The viewer shows "This page has an error." The run sends `viewer_error` with `kind: "document"` and `reason: "line_range"`.
3. `reason: "/home/me/secret"` is dropped and never sent.

All five events from that run (`command_run`, `serve_result`, `viewer_opened` and the two `viewer_error`) share one `run_id`. None of them hold the path, the file name, the spec text or the error message.

## Repo checks

`npm run check` passes: semvariant, typecheck, lint, format, and every test file. The existing telemetry test in `src/cli.test.ts` now also checks `run_id`, a forwarded viewer reason, a dropped made-up reason, and a failing `serve` that sends `reason: "line_range"`. With the reason-keeping line in `parseSpec` removed, that test fails with `reason: 'other'` instead of `'line_range'`. No website tests were added.

The release follows R0002: a separate `Release <x.y.z>` commit, then a staged npm publish that a maintainer approves.
