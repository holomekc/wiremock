import { parseJson } from "../json-number";

/** Options of POST /__admin/mappings/import (StubImport.Options in the server). */
export interface ImportOptions {
  duplicatePolicy: "OVERWRITE" | "IGNORE";
  deleteAllNotInImport: boolean;
}

/** Body of POST /__admin/mappings/import (StubImport in the server). Raw mappings as the admin API uses them. */
export interface StubImport {
  mappings: any[];
  importOptions?: ImportOptions;
}

export interface ImportPreview {
  total: number;
  /** Ids of imported mappings that already exist. */
  conflicts: string[];
  /** Imported mappings that do not exist yet. */
  added: number;
  /** Ids of existing mappings that are not part of the import. */
  notInImport: string[];
}

/** Export and import of mappings in the format of POST /__admin/mappings/import. */
export class MappingTransfer {
  /** All raw mappings, or the ones with the given ids, as import body. */
  static exportBody(rawMappings: any[], ids?: Iterable<string>): StubImport {
    if (!ids) {
      return { mappings: rawMappings };
    }
    const wanted = new Set(ids);
    return { mappings: rawMappings.filter(mapping => wanted.has(MappingTransfer.idOf(mapping) as string)) };
  }

  /** E.g. wiremock-mappings-team-a-2026-12-21.json, local date. */
  static exportFileName(scope: string, date: Date = new Date()): string {
    const safeScope = scope.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
    const pad = (value: number) => String(value).padStart(2, "0");
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return ["wiremock-mappings", safeScope, day].filter(part => part.length > 0).join("-") + ".json";
  }

  /**
   * Reads the mappings of an import file: the import format ({"mappings": [...]}, also what GET /__admin/mappings
   * returns), a plain array of mappings or a single mapping file. Throws an Error with a message for the user.
   */
  static parseImport(text: string): any[] {
    let parsed: any;
    try {
      parsed = parseJson(text);
    } catch (err: any) {
      throw new Error(`The file is not valid JSON: ${err?.message ?? err}`);
    }

    let mappings: any[] | undefined;
    if (Array.isArray(parsed)) {
      mappings = parsed;
    } else if (MappingTransfer.isObject(parsed) && Array.isArray(parsed.mappings)) {
      mappings = parsed.mappings;
    } else if (MappingTransfer.isObject(parsed) && (parsed.request || parsed.response)) {
      mappings = [parsed];
    }

    if (!mappings || mappings.length === 0) {
      throw new Error('No mappings found. Expected {"mappings": [...]}, an array of mappings or a single mapping.');
    }
    const invalid = mappings.findIndex(mapping => !MappingTransfer.isObject(mapping));
    if (invalid >= 0) {
      throw new Error(`Entry ${invalid + 1} is not a mapping object.`);
    }
    return mappings;
  }

  static preview(imported: any[], existingIds: string[]): ImportPreview {
    const existing = new Set(existingIds);
    const importedIds = new Set<string>();
    const conflicts: string[] = [];
    for (const mapping of imported) {
      const id = MappingTransfer.idOf(mapping);
      if (id) {
        importedIds.add(id);
        if (existing.has(id)) {
          conflicts.push(id);
        }
      }
    }
    return {
      total: imported.length,
      conflicts,
      added: imported.length - conflicts.length,
      notInImport: existingIds.filter(id => !importedIds.has(id)),
    };
  }

  /** Both options are always sent: the server fails on a missing deleteAllNotInImport. */
  static importBody(mappings: any[], options: ImportOptions): StubImport {
    return {
      mappings,
      importOptions: { duplicatePolicy: options.duplicatePolicy, deleteAllNotInImport: options.deleteAllNotInImport },
    };
  }

  static idOf(mapping: any): string | undefined {
    return mapping?.id ?? mapping?.uuid;
  }

  private static isObject(value: any): boolean {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
}
