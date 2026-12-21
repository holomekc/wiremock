/**
 * The lazily loaded Monaco chunk (see MONACO_IMPORTER in main.ts). Only the editor features and the languages the
 * GUI uses are bundled; JSON gets the full language service (schema completion, hover docs, validation) in a worker.
 */
import * as monaco from "monaco-editor/editor";
import "monaco-editor/features/register.all";
import * as json from "monaco-editor/languages/features/json/register";
import "monaco-editor/languages/definitions/xml/register";
import "monaco-editor/languages/definitions/html/register";
import "monaco-editor/languages/definitions/yaml/register";
import "monaco-editor/languages/definitions/ini/register";
import "monaco-editor/languages/definitions/handlebars/register";

// Angular's application builder bundles workers written as `new Worker(new URL("./x", import.meta.url))`.
(globalThis as { MonacoEnvironment?: monaco.Environment }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string): Worker {
    if (label === "json") {
      return new Worker(new URL("./json.worker", import.meta.url), { type: "module" });
    }
    return new Worker(new URL("./editor.worker", import.meta.url), { type: "module" });
  },
};

export { monaco, json };
