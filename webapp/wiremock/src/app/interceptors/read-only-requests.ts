/**
 * POST requests that only read data (or only concern the own session) and stay allowed for READ_ONLY users.
 * Paths are relative to /__admin/ without query string.
 */
export const READ_ONLY_ALLOWED_POSTS: readonly string[] = [
  "requests/find",
  "requests/count",
  "requests/unmatched/near-misses",
  "near-misses/request",
  "near-misses/request-pattern",
  "mappings/find-by-metadata",
  "auth/logout",
  "auth/password",
  "auth/totp/setup",
  "auth/totp/enable",
  "auth/totp/disable",
  "auth/totp/recovery-codes",
];

const READING_METHODS = ["GET", "HEAD", "OPTIONS"];

export const isMutating = (method: string): boolean => {
  return !READING_METHODS.includes(method.toUpperCase());
};

/** @param path admin path relative to /__admin/, e.g. "requests/find" */
export const isAllowedForReadOnly = (method: string, path: string): boolean => {
  if (!isMutating(method)) {
    return true;
  }
  return method.toUpperCase() === "POST" && READ_ONLY_ALLOWED_POSTS.includes(normalize(path));
};

const normalize = (path: string): string => {
  return path.split(/[?#]/)[0].replace(/^\/+/, "").replace(/\/+$/, "");
};
