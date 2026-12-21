import { InjectionToken } from "@angular/core";

/** What the lazily loaded Monaco chunk (monaco-setup.ts) exports. Type-only: importing this file does not load Monaco. */
export type MonacoApi = typeof import("./monaco-setup");
export type Monaco = MonacoApi["monaco"];
export type MonacoJson = MonacoApi["json"];

/**
 * Loads the Monaco chunk. Provided in main.ts with a dynamic import, so the chunk stays out of the initial bundle
 * and out of the unit-test bundle (the Karma builder cannot bundle Monaco's ESM CSS imports).
 * Without a provider (unit tests) Monaco never loads and editors stay empty.
 */
export const MONACO_IMPORTER = new InjectionToken<() => Promise<MonacoApi>>("MONACO_IMPORTER", {
  providedIn: "root",
  factory: () => () => new Promise<MonacoApi>(() => undefined),
});
