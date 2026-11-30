# Phase 1: Startup reasons

When `serve` fails to start, [[src/cli.ts#runServe]] sends `serve_result` with `ok: false` and the error's type, and nothing else. This phase adds the reason code and the run ID. Reports can then group the 26% of failed starts by what went wrong, and tell a loop of the same failure from many different runs.

```callstack [serve fails to start]
 started = startServer(spec) [[src/serve.ts#startServer]]
 ├── read = readSpec(spec) # file and spec layout errors
 ├── pages = parseSpec(read) [[src/readSpec.ts#parseSpec]] # wraps page errors in DiffmapSpecError
 ├── changes = readDocumentChanges(root, page) # git errors
 └── listen(port) # port and viewer build errors
-track("serve_result", { ok: false, error: started.name }) [[src/cli.ts#runServe]]
+track("serve_result", { ok: false, error: started.name, reason: failureReason(started) })
+└── adds run_id to every event [[src/telemetry.ts#track]]
```

[[src/readSpec.ts#parseSpec]] wraps some page errors in a new `DiffmapSpecError`. It will pass the original as `cause`, so the annotation's code still comes through.

## Reason codes

| Error type                                                                                | `reason`                                                                                                                                                                | What went wrong                                                                                               |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `DiffmapFileError`                                                                        | `not_found`, `no_access`, `read_failed`                                                                                                                                 | The spec path is missing, can't be opened, or another read failed                                             |
| `DiffmapSpecError`                                                                        | `spec_is_file`, `no_readme`, `page_unnumbered`, `page_url_clash`                                                                                                        | A file was passed instead of a folder, `README.md` is missing, a page has no number, or two pages share a URL |
| `DiffmapParseError`, `DiffmapGalleryError`, `DiffmapServicesError`, `DiffmapMermaidError` | `markdown`, `gallery`, `services`, `mermaid`                                                                                                                            | That block didn't parse                                                                                       |
| `DiffmapAnnotationError`                                                                  | `removed_fence`, `code_notes`, `preview_story`, `flow`, `changes_rev`, `changes_duplicate`, `mermaid_reference`, `reference_syntax`, `symbol_with_commit`, `line_range` | One of the ten checks in [[src/parseViewer.ts#parseViewerDocument]]                                           |
| `DiffmapGitError`                                                                         | `bad_rev`, `commit_missing`, `git_missing`, `git_failed`, `file_missing_at_rev`, `binary_at_rev`, `line_past_end`, `changes_file_unchanged`, `path_escapes`             | A rev or file in the spec doesn't match the repo, or git itself failed                                        |
| `DiffmapServeError`, `DiffmapRegistryError`                                               | `viewer_not_built`, `port_in_use`, `listen_failed`, `registry`                                                                                                          | The server couldn't start                                                                                     |
| Anything else                                                                             | `other`                                                                                                                                                                 | Not classified yet                                                                                            |

## Phase goals

1. **A spec with a broken reference.** A developer runs `serve` on a spec with `[[src/app.ts#L5-]]`. The terminal shows the same message as today. PostHog gets:

   ```json
   [
     {
       "event": "command_run",
       "properties": { "command": "serve", "run_id": "3b9f0c2e-…" }
     },
     {
       "event": "serve_result",
       "properties": {
         "ok": false,
         "error": "DiffmapAnnotationError",
         "reason": "reference_syntax",
         "run_id": "3b9f0c2e-…"
       }
     }
   ]
   ```

2. **A missing spec folder.** `serve docs/nope/` sends `error: "DiffmapFileError"`, `reason: "not_found"`. The path is not sent.
3. **A busy port.** `serve spec/ --port 4600` while 4600 is taken sends `reason: "port_in_use"`. The port number is not sent.
4. **Opted out.** With `DO_NOT_TRACK=1`, nothing is sent, as today.
5. **A successful start.** `serve_result` with `ok: true` keeps its page and fence counts and gains `run_id`.
