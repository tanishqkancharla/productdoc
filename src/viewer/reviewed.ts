import { useEffect, useMemo, useState } from "react";
import type { ChangedFile } from "../changes.js";
import { hashNumber } from "./lineComments.tsx";
import {
  legacyStorageKey,
  readMigratedStorage,
  writeMigratedStorage,
} from "./storage.ts";

/** Each repository-scoped path, mapped to the hash of the diff the reader reviewed. */
type ReviewedFiles = Record<string, number>;

/**
 * Files the reader marked reviewed, saved in localStorage under `key`. A file
 * counts as reviewed only while its diff is the one the reader saw, so a file
 * that changes afterwards needs reviewing again.
 */
export function useReviewedFiles(key: string, repository: string | undefined) {
  const [reviewed, setReviewed] = useState(() => loadReviewed(key));
  useEffect(() => {
    try {
      writeMigratedStorage(
        key,
        legacyStorageKey(key),
        Object.keys(reviewed).length === 0
          ? undefined
          : JSON.stringify(reviewed),
      );
    } catch (cause) {
      console.warn("productdoc could not save reviewed files", cause);
    }
  }, [key, reviewed]);
  return useMemo(() => {
    // Preserve existing primary paths. NUL cannot occur in a Git path.
    const fileKey = (path: string) =>
      repository === undefined ? path : `${repository}\0${path}`;
    return {
      isReviewed: (file: ChangedFile) =>
        reviewed[fileKey(file.path)] === diffHash(file),
      setReviewed: (file: ChangedFile, value: boolean) =>
        setReviewed((current) => {
          const id = fileKey(file.path);
          const { [id]: _, ...rest } = current;
          return value ? { ...rest, [id]: diffHash(file) } : rest;
        }),
    };
  }, [repository, reviewed]);
}

// Files can be large and every render asks, so each loaded file is hashed once.
const hashes = new WeakMap<ChangedFile, number>();

function diffHash(file: ChangedFile) {
  let hash = hashes.get(file);
  if (hash === undefined) {
    hash = hashNumber(
      JSON.stringify([file.prevPath, file.contents, file.patch]),
    );
    hashes.set(file, hash);
  }
  return hash;
}

function loadReviewed(key: string): ReviewedFiles {
  try {
    const saved = readMigratedStorage(key, legacyStorageKey(key));
    // SAFETY: only useReviewedFiles writes this key, with this shape.
    return saved === undefined ? {} : (JSON.parse(saved) as ReviewedFiles);
  } catch {
    return {};
  }
}
