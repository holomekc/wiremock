import { TestBed } from "@angular/core/testing";
import { FakeMonaco } from "../testing/fake-monaco";
import { MONACO_IMPORTER } from "./monaco/monaco-api";
import { MONACO_STYLESHEET, MONACO_THEMES, MonacoLoaderService } from "./monaco/monaco-loader.service";

const TEXT_ON_SURFACE: [string[], string[]][] = [
  [
    ["ink", "mute"],
    ["bg", "list", "band", "band-request", "band-response", "selected"],
  ],
  [
    ["get", "post", "put", "delete", "any"],
    ["bg", "list", "selected"],
  ],
  [["key", "string", "number"], ["code"]],
  [["accent"], ["bg", "list"]],
  [["on-accent"], ["accent"]],
  [["nav-ink"], ["nav", "nav-on"]],
  [["brand-orange"], ["nav"]],
  [["good", "bad"], ["bg"]],
];

interface MonacoTheme {
  rules: { token: string; foreground: string }[];
  colors: Record<string, string>;
}

describe("Theme colours", () => {
  let host: HTMLElement;

  const colour = (name: string): string => {
    const value = getComputedStyle(host).getPropertyValue(`--wm-${name}`).trim().toLowerCase();
    return /^#...$/.test(value) ? value.replace(/[^#]/g, "$&$&") : value;
  };

  const channels = (hex: string): number[] => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));

  // WCAG 2.1 relative luminance
  const luminance = (hex: string): number => {
    const [red, green, blue] = channels(hex)
      .map(channel => channel / 255)
      .map(channel => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };

  const contrast = (one: string, other: string): number => {
    const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  };

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
  });

  afterEach(() => host.remove());

  for (const mode of ["light", "dark"] as const) {
    describe(mode, () => {
      beforeEach(() => host.setAttribute("data-bs-theme", mode));

      it("uses the blue and orange of the logo", () => {
        expect(colour("brand-blue")).toBe("#0399cc");
        expect(colour("brand-orange")).toBe("#f7931e");
      });

      it("has readable text on every surface", () => {
        for (const [texts, surfaces] of TEXT_ON_SURFACE) {
          for (const text of texts) {
            for (const surface of surfaces) {
              expect(contrast(colour(text), colour(surface)))
                .withContext(`${text} on ${surface}`)
                .toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      });

      it("has the accent as channels for Bootstrap", () => {
        expect(colour("accent-rgb")).toBe(channels(colour("accent")).join(", "));
      });

      it("has the same colours in the editor", async () => {
        const fake = new FakeMonaco();
        TestBed.configureTestingModule({
          providers: [{ provide: MONACO_IMPORTER, useValue: () => Promise.resolve(fake.monacoApi) }],
        });
        const loading = TestBed.inject(MonacoLoaderService).load();
        const stylesheets = document.head.querySelectorAll(`link[href$="${MONACO_STYLESHEET}"]`);
        stylesheets.forEach(link => link.dispatchEvent(new Event("load")));
        await loading;
        stylesheets.forEach(link => link.remove());

        const theme = fake.definedThemes[MONACO_THEMES[mode]] as MonacoTheme;
        const token = (name: string) => `#${theme.rules.find(rule => rule.token === name)?.foreground}`;
        expect(theme.colors["editor.background"]).toBe(colour("code"));
        expect(token("string.key.json")).toBe(colour("key"));
        expect(token("string.value.json")).toBe(colour("string"));
        expect(token("number")).toBe(colour("number"));
      });
    });
  }
});
