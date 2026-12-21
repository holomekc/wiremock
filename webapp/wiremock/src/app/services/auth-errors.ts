import { HttpErrorResponse } from "@angular/common/http";

/** Readable text for an error of the admin API ({"errors":[{"code":401,"title":"..."}]}). */
export const authErrorMessage = (err: unknown, fallbacks: { [status: number]: string } = {}): string => {
  if (err instanceof HttpErrorResponse) {
    if (fallbacks[err.status]) {
      return fallbacks[err.status];
    }
    const title = err.error?.errors?.[0]?.title;
    if (typeof title === "string" && title.length > 0) {
      return title;
    }
    if (err.status === 0) {
      return "WireMock is not reachable";
    }
    return `${err.status} ${err.statusText}`.trim();
  }
  return "Unknown error";
};
