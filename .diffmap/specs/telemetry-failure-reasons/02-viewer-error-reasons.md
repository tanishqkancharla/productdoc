# Phase 2: Viewer error reasons

While `serve` runs, the viewer page sends `viewer_error` with `kind: "document"` when a page stops parsing after an edit, and `kind: "changes"` when the Diff panel can't load a commit. Today the page only gets an error message back from `serve`. It can't send that message, because it may hold paths or spec text.

This phase has `serve` send the reason code next to the message. The page passes the code back in `viewer_error`. `serve` only accepts codes from the fixed list, as it already does for every viewer property in [[src/serve.ts#readViewerEvent]].

```mermaid [Where the viewer's reason comes from]
sequenceDiagram
    participant V as Viewer page
    participant S as serve
    participant P as PostHog
    V->>S: load a page or changes
    S-->>V: error message + reason
    V->>S: viewer_error (kind, reason)
    S->>S: drop unless reason is listed
    S->>P: viewer_error (kind, reason, run_id)
```

What changes:

- [[src/serve.ts#documentBody]] adds `parseReason` next to `parseError`, and the spec and changes answers add `reason` next to `error`.
- [[src/viewer/main.tsx#trackPageError]] sends that reason. A page the URL doesn't name sends `no_page`.
- [[src/viewer/changesSource.ts#loadLocalChanges]] sends the server's reason, or `unreachable` when `serve` didn't answer.
- `source` and `excerpt` errors send `other` for now.

## Phase goals

1. **An edit breaks a page.** A developer saves a page with a reference past the end of its file. The viewer shows the same error as today. PostHog gets `viewer_error` with `kind: "document"`, `reason: "line_past_end"`, and the same `run_id` as the `serve` run.
2. **The Diff panel can't load a commit.** A spec names a commit the repo doesn't have. The panel shows its error, and PostHog gets `kind: "changes"`, `reason: "commit_missing"`.
3. **The server stopped.** The panel can't reach `serve`. The page tries to send `reason: "unreachable"`; when `serve` is gone, nothing arrives, as today.
4. **A made-up reason.** A page posts `reason: "/home/me/secret"`. `serve` drops the event.
