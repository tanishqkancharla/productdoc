import * as errore from "errore";

/** What stopped `serve` or a viewer load, sent with telemetry. Fixed codes only: never paths, messages, or spec text (R0011). */
export const failureReasons = [
  // DiffmapFileError, from the file system's code
  "not_found",
  "no_access",
  "read_failed",
  // DiffmapSpecError
  "spec_is_file",
  "no_readme",
  "page_unnumbered",
  "page_url_clash",
  // One per error type
  "markdown",
  "gallery",
  "services",
  "mermaid",
  "registry",
  // DiffmapAnnotationError
  "removed_fence",
  "code_notes",
  "preview_story",
  "flow",
  "changes_rev",
  "changes_duplicate",
  "mermaid_reference",
  "reference_syntax",
  "symbol_with_commit",
  "line_range",
  // DiffmapGitError
  "bad_rev",
  "commit_missing",
  "git_missing",
  "git_failed",
  "file_missing_at_rev",
  "binary_at_rev",
  "line_past_end",
  "changes_file_unchanged",
  "path_escapes",
  // DiffmapServeError
  "viewer_not_built",
  "port_in_use",
  "listen_failed",
  "no_page",
  "preview_build",
  // The viewer could not reach `serve`
  "unreachable",
  "other",
] as const;
export type FailureReason = (typeof failureReasons)[number];

/** The failure reason an error carries, or the file system's code for a file error. */
export function failureReason(error: Error): FailureReason {
  if ("failureReason" in error) return error.failureReason as FailureReason;
  if (DiffmapFileError.is(error)) {
    const code = (error.cause as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return "not_found";
    if (code === "EACCES" || code === "EPERM") return "no_access";
    return "read_failed";
  }
  return "other";
}

export class DiffmapServeError extends errore.createTaggedError({
  name: "DiffmapServeError",
  message: "product-doc server failed: $reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    reason: string;
    failureReason: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason;
  }
}

export class DiffmapFileError extends errore.createTaggedError({
  name: "DiffmapFileError",
  message: "product-doc could not read $path: $reason",
}) {}

export class DiffmapRegistryError extends errore.createTaggedError({
  name: "DiffmapRegistryError",
  message: "product-doc registry failed: $reason",
}) {
  readonly failureReason = "registry";
}

export class DiffmapSpecError extends errore.createTaggedError({
  name: "DiffmapSpecError",
  message: "product-doc spec $path: $reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    path: string;
    reason: string;
    failureReason: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason;
  }
}

export class DiffmapMermaidError extends errore.createTaggedError({
  name: "DiffmapMermaidError",
  message: "product-doc could not parse mermaid in $path ($where): $reason",
}) {
  readonly failureReason = "mermaid";
}

export class DiffmapServicesError extends errore.createTaggedError({
  name: "DiffmapServicesError",
  message: "product-doc could not parse services in $path ($where): $reason",
}) {
  readonly failureReason = "services";
}

export class DiffmapGalleryError extends errore.createTaggedError({
  name: "DiffmapGalleryError",
  message: "product-doc could not parse a gallery in $path: $reason",
}) {
  readonly failureReason = "gallery";
}

export class DiffmapParseError extends errore.createTaggedError({
  name: "DiffmapParseError",
  message: "product-doc could not parse markdown",
}) {
  readonly failureReason = "markdown";
}

export class DiffmapAnnotationError extends errore.createTaggedError({
  name: "DiffmapAnnotationError",
  message: "product-doc source annotation: $reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    reason: string;
    failureReason: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason;
  }
}

export class DiffmapGitError extends errore.createTaggedError({
  name: "DiffmapGitError",
  message: "$reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    reason: string;
    failureReason: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason;
  }
}

export class DiffmapDefinitionError extends errore.createTaggedError({
  name: "DiffmapDefinitionError",
  message: "$reason",
}) {}

export class DiffmapShareError extends errore.createTaggedError({
  name: "DiffmapShareError",
  message: "product-doc share failed: $reason",
}) {}

export class ProductdocAuthError extends errore.createTaggedError({
  name: "ProductdocAuthError",
  message: "product-doc sign-in failed: $reason",
}) {}

export class ProductdocRequestError extends errore.createTaggedError({
  name: "ProductdocRequestError",
  message: "$reason",
}) {
  /** The HTTP status productdoc.dev answered, or 0 when it couldn't be reached. */
  status = 0;
}

export class DiffmapUpdateError extends errore.createTaggedError({
  name: "DiffmapUpdateError",
  message: "product-doc update failed: $reason",
}) {}

export class DiffmapTelemetryError extends errore.createTaggedError({
  name: "DiffmapTelemetryError",
  message: "product-doc telemetry failed: $reason",
}) {}
