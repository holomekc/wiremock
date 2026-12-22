const SHORT = 34;
const TAIL_MIN = 14;
const TAIL_MAX = 24;

/**
 * Splits a long path into a head, which may be cut, and a tail, which stays visible: the last segment, but at most
 * 24 characters. Paths often differ only at the end.
 */
export const pathParts = (url: string | undefined): [string, string] => {
  if (!url || url.length <= SHORT) {
    return [url ?? "", ""];
  }
  const cut = Math.max(url.lastIndexOf("/", url.length - TAIL_MIN), url.length - TAIL_MAX);
  return [url.substring(0, cut), url.substring(cut)];
};
