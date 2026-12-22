import { LoggedRequest } from "../model/wiremock/logged-request";
import { parseJson } from "../model/json-number";
import { UtilService } from "./util.service";

/** Plain JSON of a stub mapping, as the admin API takes it. */
export interface StubMappingJson {
  request: {
    method: string;
    urlPath: string;
    queryParameters?: { [key: string]: any };
    bodyPatterns?: any[];
  };
  response: { status: number; body?: string; headers?: { [key: string]: string } };
  persistent: boolean;
}

/** Builds stub mappings from journal requests as objects, so JSON.stringify does the escaping. */
export class RequestStubBuilder {
  /** Method, exact url path, every query parameter and the body. Answers 200 without a body and stays after a restart. */
  static stubFor(request: LoggedRequest): StubMappingJson {
    const stub: StubMappingJson = {
      request: { method: request.method, urlPath: request.url.split("?")[0] },
      response: { status: 200 },
      persistent: true,
    };

    const queryParameters = RequestStubBuilder.queryParametersOf(request);
    if (Object.keys(queryParameters).length > 0) {
      stub.request.queryParameters = queryParameters;
    }

    const body = RequestStubBuilder.bodyPatternOf(request);
    if (body) {
      stub.request.bodyPatterns = [body];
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

  static toJson(stub: StubMappingJson): string {
    return JSON.stringify(stub, null, 2);
  }

  /** How the body is compared: by its meaning if it is JSON or XML, otherwise as it is. */
  private static bodyPatternOf(request: LoggedRequest): object | undefined {
    const { body, bodyAsBase64 } = request;
    // the boundary of a multipart body is another one in every request
    if (!body || RequestStubBuilder.contentTypeOf(request).startsWith("multipart/")) {
      return undefined;
    }
    // bytes that are no text got lost in body
    if (body.includes("\uFFFD") && bodyAsBase64) {
      return { binaryEqualTo: bodyAsBase64 };
    }
    const json = RequestStubBuilder.parseJsonBody(body);
    if (json !== undefined) {
      return { equalToJson: json };
    }
    return RequestStubBuilder.isXml(body) ? { equalToXml: body } : { equalTo: body };
  }

  private static contentTypeOf(request: LoggedRequest): string {
    const headers: Record<string, unknown> = request.headers ?? {};
    const name = Object.keys(headers).find(key => key.toLowerCase() === "content-type");
    return name ? String(headers[name]).toLowerCase() : "";
  }

  private static isXml(body: string): boolean {
    return (
      body.trimStart().startsWith("<") &&
      !new DOMParser().parseFromString(body, "application/xml").querySelector("parsererror")
    );
  }

  private static parseJsonBody(body: string): object | undefined {
    if (!/^\s*[[{]/.test(body)) {
      return undefined;
    }
    try {
      return parseJson(body);
    } catch {
      return undefined;
    }
  }

  private static queryParametersOf(request: LoggedRequest): { [key: string]: any } {
    const result: { [key: string]: any } = {};
    for (const [key, values] of Object.entries(request.queryValues())) {
      result[key] =
        values.length === 1 ? { equalTo: values[0] } : { hasExactly: values.map(value => ({ equalTo: value })) };
    }
    return result;
  }
}
