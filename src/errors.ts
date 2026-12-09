import * as errore from "errore";

/** What stopped `serve` or a viewer load, sent with telemetry. Fixed codes only: never paths, messages, or spec text (R0011). */
export const failureReasons = [
  // ProductdocFileError, from the file system's code
  "not_found",
  "no_access",
  "read_failed",
  // ProductdocSpecError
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
  // ProductdocAnnotationError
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
  // ProductdocGitError
  "bad_rev",
  "commit_missing",
  "git_missing",
  "git_failed",
  "file_missing_at_rev",
  "binary_at_rev",
  "line_past_end",
  "changes_file_unchanged",
  "path_escapes",
  // ProductdocServeError
  "viewer_not_built",
  "port_in_use",
  "listen_failed",
  "no_page",
  "preview_build",
  // ProductdocShareError, ProductdocAuthError, ProductdocRequestError
  "not_allowed",
  "unauthenticated",
  "rate_limited",
  "request_failed",
  "auth_cancelled",
  "auth_expired",
  "auth_failed",
  "not_shared",
  "dev_app_preview",
  "missing_media",
  "privacy_blocked",
  "too_large",
  // The viewer or CLI could not reach the server
  "unreachable",
  "other",
] as const;
export type FailureReason = (typeof failureReasons)[number];

/** The failure reason an error carries, or the file system's or HTTP status's code. */
export function failureReason(error: Error): FailureReason {
  if ("failureReason" in error && typeof error.failureReason === "string")
    return error.failureReason as FailureReason;
  if (error instanceof ProductdocRequestError) {
    if (error.status === 0) return "unreachable";
    if (error.status === 401) return "unauthenticated";
    if (error.status === 403) return "not_allowed";
    if (error.status === 404) return "not_found";
    if (error.status === 429) return "rate_limited";
    return "request_failed";
  }
  if (ProductdocFileError.is(error)) {
    const code = (error.cause as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return "not_found";
    if (code === "EACCES" || code === "EPERM") return "no_access";
    return "read_failed";
  }
  return "other";
}

export class ProductdocServeError extends errore.createTaggedError({
  name: "ProductdocServeError",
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

export class ProductdocFileError extends errore.createTaggedError({
  name: "ProductdocFileError",
  message: "product-doc could not read $path: $reason",
}) {}

export class ProductdocRegistryError extends errore.createTaggedError({
  name: "ProductdocRegistryError",
  message: "product-doc registry failed: $reason",
}) {
  readonly failureReason = "registry";
}

export class ProductdocSpecError extends errore.createTaggedError({
  name: "ProductdocSpecError",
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

export class ProductdocMermaidError extends errore.createTaggedError({
  name: "ProductdocMermaidError",
  message: "product-doc could not parse mermaid in $path ($where): $reason",
}) {
  readonly failureReason = "mermaid";
}

export class ProductdocServicesError extends errore.createTaggedError({
  name: "ProductdocServicesError",
  message: "product-doc could not parse services in $path ($where): $reason",
}) {
  readonly failureReason = "services";
}

export class ProductdocGalleryError extends errore.createTaggedError({
  name: "ProductdocGalleryError",
  message: "product-doc could not parse a gallery in $path: $reason",
}) {
  readonly failureReason = "gallery";
}

export class ProductdocParseError extends errore.createTaggedError({
  name: "ProductdocParseError",
  message: "product-doc could not parse markdown",
}) {
  readonly failureReason = "markdown";
}

export class ProductdocAnnotationError extends errore.createTaggedError({
  name: "ProductdocAnnotationError",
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

export class ProductdocGitError extends errore.createTaggedError({
  name: "ProductdocGitError",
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

export class ProductdocDefinitionError extends errore.createTaggedError({
  name: "ProductdocDefinitionError",
  message: "$reason",
}) {}

export class ProductdocShareError extends errore.createTaggedError({
  name: "ProductdocShareError",
  message: "product-doc share failed: $reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    reason: string;
    failureReason?: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason ?? "other";
  }
}

export class ProductdocAuthError extends errore.createTaggedError({
  name: "ProductdocAuthError",
  message: "product-doc sign-in failed: $reason",
}) {
  readonly failureReason: FailureReason;
  constructor(args: {
    reason: string;
    failureReason?: FailureReason;
    cause?: unknown;
  }) {
    super(args);
    this.failureReason = args.failureReason ?? "auth_failed";
  }
}

export class ProductdocRequestError extends errore.createTaggedError({
  name: "ProductdocRequestError",
  message: "$reason",
}) {
  /** The HTTP status productdoc.dev answered, or 0 when it couldn't be reached. */
  status = 0;
}

export class ProductdocUpdateError extends errore.createTaggedError({
  name: "ProductdocUpdateError",
  message: "product-doc update failed: $reason",
}) {}

export class ProductdocTelemetryError extends errore.createTaggedError({
  name: "ProductdocTelemetryError",
  message: "product-doc telemetry failed: $reason",
}) {}
