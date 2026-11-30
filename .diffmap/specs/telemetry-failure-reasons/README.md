# Clearer telemetry failure reasons

Daily telemetry reports keep flagging two problems: `serve` fails to start in about 26% of runs, and the viewer reports `document` and `changes` errors. But telemetry only records the error's type, such as `DiffmapAnnotationError`. One type covers many different mistakes, so no report can say what actually went wrong.

The [Nov 10 investigation](https://ampcode.com/threads/T-01a1c783-181c-72a5-a29f-6b689087e230) showed the cost. One install failed 695 times in a row with `DiffmapAnnotationError`, about once a minute. Telemetry couldn't say which of roughly ten annotation mistakes it hit, or whether every run used the same spec. Another install sent three `DiffmapFileError` results with no matching `command_run`. Telemetry couldn't tell three separate runs from one run whose events arrived three times.

## What changes

Two new properties, both safe to send:

- **`reason`**: a fixed code that says what went wrong, such as `reference_syntax` or `port_in_use`. It goes on failed `serve_result` events and on `viewer_error` events. Each code comes from a fixed list in the source. Paths, spec text, error messages and stderr are never sent.
- **`run_id`**: a random ID made fresh each time productdoc runs. It goes on every event from that run, including viewer events the run forwards. It shows which command, result and viewer errors belong together, and which runs repeat.

```json [A failed start today]
{
  "event": "serve_result",
  "properties": { "ok": false, "error": "DiffmapAnnotationError" }
}
```

```json [The same failure after this change]
{
  "event": "serve_result",
  "properties": {
    "ok": false,
    "error": "DiffmapAnnotationError",
    "reason": "reference_syntax",
    "run_id": "3b9f0c2e-…"
  }
}
```

The opt-outs don't change: `DIFFMAP_TELEMETRY=0` or `false`, `DO_NOT_TRACK`, `CI`, and `DIFFMAP_DEV=1` all still turn telemetry off, because the new properties go through the same [[src/telemetry.ts#track]].

## Implementation

Each error that can stop `serve` gets its reason code where it is created, so the compiler makes every new error pick one. One function turns an error into its code. It reads the code the error carries, follows `cause` when an error wraps another one, maps file system codes such as `ENOENT`, and falls back to `other`.

```ts
// errors.ts (proposed)
export const failureReasons = [
  "not_found",
  "reference_syntax",
  "port_in_use",
  /* … */ "other",
] as const;
export type FailureReason = (typeof failureReasons)[number];

// telemetry.ts (proposed)
const runId = randomUUID(); // once per process

export function failureReason(error: Error): FailureReason {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ("failureReason" in e) return e.failureReason as FailureReason;
    const errno = (e as NodeJS.ErrnoException).code;
    if (errno === "ENOENT" || errno === "ENOTDIR") return "not_found";
    if (errno === "EACCES" || errno === "EPERM") return "no_access";
  }
  return "other";
}
```

- [Phase 1: Startup reasons](01-startup-reasons.md): `run_id` on every event, and `reason` on failed `serve_result`.
- [Phase 2: Viewer error reasons](02-viewer-error-reasons.md): `reason` on `viewer_error` for `document` and `changes`.

Both phases ship in one release. [Proof](03-proof.md) covers how the change is checked before it ships.

## Not included

- `source` and `excerpt` viewer errors send `reason: "other"` for now. Giving them real codes means coding 13 more errors in `definitions.ts`; it can follow if the reports need it.
- No client timestamp or retries. The investigation saw results timestamped before their commands; `run_id` lets reports pair them anyway.
