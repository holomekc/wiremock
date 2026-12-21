import { LoggedRequest } from "../model/wiremock/logged-request";
import { UtilService } from "./util.service";

export interface RequestStubOptions {
  /** Match a JSON body with equalToJson. Other bodies are never matched. */
  includeJsonBody?: boolean;
}

/** Plain JSON of a stub mapping, as the admin API takes it. */
export interface StubMappingJson {
  request: {
    method: string;
    urlPath: string;
    queryParameters?: { [key: string]: any };
    bodyPatterns?: any[];
  };
  response: { status: number; body?: string; headers?: { [key: string]: string } };
}

/** Builds stub mappings from journal requests as objects, so JSON.stringify does the escaping. */
export class RequestStubBuilder {
  /** Method, exact url path and every query parameter with equalTo. Answers 200 without a body. */
  static stubFor(request: LoggedRequest, options: RequestStubOptions = {}): StubMappingJson {
    const stub: StubMappingJson = {
      request: { method: request.method, urlPath: request.url.split("?")[0] },
      response: { status: 200 },
    };

    const queryParameters = RequestStubBuilder.queryParametersOf(request);
    if (Object.keys(queryParameters).length > 0) {
      stub.request.queryParameters = queryParameters;
    }

    if (options.includeJsonBody) {
      const json = RequestStubBuilder.parseJsonBody(request);
      if (json !== undefined) {
        stub.request.bodyPatterns = [{ equalToJson: json }];
      }
    }

    return stub;
  }

  /** Like stubFor, but matches the SOAP operation by XPath and answers with XML. Undefined for non-SOAP bodies. */
  static soapStubFor(request: LoggedRequest): StubMappingJson | undefined {
    const body = request.body;
    const envelope = body?.match(UtilService.getSoapRecognizeRegex());
    const soapMethod = body?.match(UtilService.getSoapMethodRegex());
    if (!envelope || !soapMethod) {
      return undefined;
    }

    const xPathNamespaces: { [prefix: string]: string } = {};
    const namespaceRegex = UtilService.getSoapNamespaceRegex();
    let namespace;
    while ((namespace = namespaceRegex.exec(body)) !== null) {
      xPathNamespaces[namespace[1]] = namespace[2];
    }

    const stub = RequestStubBuilder.stubFor(request);
    stub.request.bodyPatterns = [
      {
        matchesXPath: `/${envelope[1]}:Envelope/${envelope[2]}:Body/${soapMethod[1]}:${soapMethod[2]}`,
        xPathNamespaces,
      },
    ];
    stub.response = { status: 200, body: "", headers: { "Content-Type": "text/xml" } };
    return stub;
  }

  /** The body is a JSON object or array. */
  static isJsonBody(request: LoggedRequest): boolean {
    return RequestStubBuilder.parseJsonBody(request) !== undefined;
  }

  static toJson(stub: StubMappingJson): string {
    return JSON.stringify(stub, null, 2);
  }

  private static parseJsonBody(request: LoggedRequest): object | undefined {
    if (!request.body) {
      return undefined;
    }
    try {
      const json = JSON.parse(request.body);
      return json !== null && typeof json === "object" ? json : undefined;
    } catch {
      return undefined;
    }
  }

  private static queryParametersOf(request: LoggedRequest): { [key: string]: any } {
    const result: { [key: string]: any } = {};
    for (const [key, values] of Object.entries(RequestStubBuilder.queryValuesOf(request))) {
      result[key] =
        values.length === 1 ? { equalTo: values[0] } : { hasExactly: values.map(value => ({ equalTo: value })) };
    }
    return result;
  }

  /** Decoded values per query parameter, preferring what the journal parsed. */
  private static queryValuesOf(request: LoggedRequest): { [key: string]: string[] } {
    const values: { [key: string]: string[] } = {};
    if (request.queryParams) {
      for (const parameter of Object.values<any>(request.queryParams)) {
        values[parameter.key] = parameter.values;
      }
      return values;
    }

    const queryIndex = request.url.indexOf("?");
    if (queryIndex > -1) {
      new URLSearchParams(request.url.substring(queryIndex + 1)).forEach((value, key) => {
        (values[key] = values[key] || []).push(value);
      });
    }
    return values;
  }
}
