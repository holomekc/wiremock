import { DOCUMENT, Inject, Injectable } from "@angular/core";
import { MONACO_IMPORTER, Monaco, MonacoApi } from "./monaco-api";

/**
 * Monaco's CSS as a separate, non-injected style bundle (angular.json). esbuild extracts the CSS that Monaco's ESM
 * modules import into hashed files nobody loads, so the editor needs this stylesheet next to the lazy chunk.
 */
export const MONACO_STYLESHEET = "monaco.css";

export const MONACO_THEMES = { light: "wiremock-light", dark: "wiremock-dark" } as const;

/** Loads Monaco on first use: the lazy chunk, its stylesheet and the WireMock themes. */
@Injectable({ providedIn: "root" })
export class MonacoLoaderService {
  private loading?: Promise<MonacoApi>;

  constructor(
    @Inject(MONACO_IMPORTER) private importer: () => Promise<MonacoApi>,
    @Inject(DOCUMENT) private document: Document
  ) {}

  load(): Promise<MonacoApi> {
    this.loading ??= Promise.all([this.importer(), this.loadStylesheet()]).then(([api]) => {
      MonacoLoaderService.defineThemes(api.monaco);
      return api;
    });
    return this.loading;
  }

  private loadStylesheet(): Promise<void> {
    return new Promise(resolve => {
      const link = this.document.createElement("link");
      link.rel = "stylesheet";
      link.href = MONACO_STYLESHEET;
      // A missing stylesheet makes the editor ugly, not unusable: go on either way.
      link.addEventListener("load", () => resolve());
      link.addEventListener("error", () => resolve());
      this.document.head.appendChild(link);
    });
  }

  // Same backgrounds as the former Ace themes, so the editor blends into Bootstrap's light and dark mode.
  private static defineThemes(monaco: Monaco) {
    monaco.editor.defineTheme(MONACO_THEMES.light, {
      base: "vs",
      inherit: true,
      rules: [],
      colors: { "editor.background": "#f8f9fa" },
    });
    monaco.editor.defineTheme(MONACO_THEMES.dark, {
      base: "vs-dark",
      inherit: true,
      rules: [],
      colors: { "editor.background": "#1a1d20" },
    });
  }
}
