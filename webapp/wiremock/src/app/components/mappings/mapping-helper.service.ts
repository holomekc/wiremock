import { Injectable } from "@angular/core";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { UtilService } from "../../services/util.service";

@Injectable()
export class MappingHelperService {
  // private static COPY_FAILURE = 'Was not able to copy. Details in log';

  /** Sets the comment of the mapping. A blank comment removes it, and with it metadata that became empty. */
  static helperSetComment(mapping: StubMapping | undefined, comment: string): StubMapping | undefined {
    if (!mapping) {
      return undefined;
    }
    if (comment.trim().length > 0) {
      MappingHelperService.guiMetadata(mapping)[UtilService.COMMENT_KEY] = comment;
      return mapping;
    }
    const gui = mapping.metadata?.[UtilService.WIREMOCK_GUI_KEY];
    if (gui) {
      delete gui[UtilService.COMMENT_KEY];
      if (Object.keys(gui).length === 0) {
        delete mapping.metadata[UtilService.WIREMOCK_GUI_KEY];
      }
      if (Object.keys(mapping.metadata).length === 0) {
        delete mapping.metadata;
      }
    }
    return mapping;
  }

  private static guiMetadata(mapping: StubMapping): any {
    if (UtilService.isUndefined(mapping.metadata)) {
      mapping.metadata = {};
    }
    if (UtilService.isUndefined(mapping.metadata[UtilService.WIREMOCK_GUI_KEY])) {
      mapping.metadata[UtilService.WIREMOCK_GUI_KEY] = {};
    }
    return mapping.metadata[UtilService.WIREMOCK_GUI_KEY];
  }

  static helperAddResponseTemplatingTransformer(mapping?: StubMapping): StubMapping | undefined {
    if (mapping && mapping.response) {
      if (!mapping.response.transformers) {
        mapping.response.transformers = ["response-template"];
      } else if (
        typeof mapping.response.transformers.includes === "function" &&
        typeof mapping.response.transformers.push === "function"
      ) {
        const transformers = mapping.response.transformers as string[];
        if (!transformers.includes("response-template")) {
          transformers.push("response-template");
        }
      }
      return mapping;
    }
    return undefined;
  }

  static helperAddWebhook(mapping?: StubMapping): StubMapping | undefined {
    if (mapping) {
      if (UtilService.isUndefined(mapping.serveEventListeners)) {
        mapping.serveEventListeners = [];
      }
      mapping.serveEventListeners.push({
        name: "webhook",
        parameters: {
          method: "POST",
          url: "https://localhost",
          headers: {
            "Content-Type": "application/json",
          },
          body: "{}",
        },
      });
      return mapping;
    }

    return undefined;
  }
}
