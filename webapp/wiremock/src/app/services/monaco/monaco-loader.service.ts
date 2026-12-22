import { DOCUMENT, inject, Injectable } from "@angular/core";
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
  private readonly importer = inject(MONACO_IMPORTER);
  private readonly document = inject(DOCUMENT);
  private loading?: Promise<MonacoApi>;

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

  // Same colours as --wm-code, --wm-key, --wm-string and --wm-number in theme.scss. Monaco cannot read variables.
  private static defineThemes(monaco: Monaco) {
    monaco.editor.defineTheme(MONACO_THEMES.light, {
      base: "vs",
      inherit: true,
      rules: MonacoLoaderService.jsonRules("0b5a8a", "a23a12", "1f6f43"),
      colors: { "editor.background": "#f5f7f9" },
    });
    monaco.editor.defineTheme(MONACO_THEMES.dark, {
      base: "vs-dark",
      inherit: true,
      rules: MonacoLoaderService.jsonRules("8cc8f7", "f0a988", "a5d6a7"),
      colors: { "editor.background": "#10151a" },
    });
  }

  private static jsonRules(key: string, value: string, number: string) {
    return [
      { token: "string.key.json", foreground: key },
      { token: "string.value.json", foreground: value },
      { token: "number", foreground: number },
      { token: "keyword.json", foreground: number },
    ];
  }
}
