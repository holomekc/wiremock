import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import {
  STUB_MAPPING_FILE_MATCH,
  STUB_MAPPING_SCHEMA_URI,
  STUB_MAPPING_SCHEMA_URL,
  StubMappingSchemaService,
} from "./stub-mapping-schema.service";
import { FakeMonaco } from "../../testing/fake-monaco";

describe("StubMappingSchemaService", () => {
  let service: StubMappingSchemaService;
  let http: HttpTestingController;
  let fake: FakeMonaco;

  const generatedSchema = {
    title: "WireMock stub mapping",
    type: "object",
    $schema: "http://json-schema.org/draft-04/schema#",
    definitions: { "stub-mapping": { type: "object" }, "stub-mappings": { type: "object" } },
    oneOf: [{ $ref: "#/definitions/stub-mapping" }, { $ref: "#/definitions/stub-mappings" }],
  };

  interface SchemaEntry {
    uri: string;
    fileMatch: string[];
    schema: Record<string, unknown>;
  }

  const schemas = (): SchemaEntry[] => {
    return fake.jsonDefaults.diagnosticsOptions["schemas"] as SchemaEntry[];
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(StubMappingSchemaService);
    http = TestBed.inject(HttpTestingController);
    fake = new FakeMonaco();
  });

  afterEach(() => http.verify());

  it("registers the generated schema for stub mapping models", async () => {
    const registering = service.register(fake.monacoApi.json);
    http.expectOne(STUB_MAPPING_SCHEMA_URL).flush(generatedSchema);

    expect(await registering).toBeTrue();
    expect(schemas().length).toBe(1);
    expect(schemas()[0].uri).toBe(STUB_MAPPING_SCHEMA_URI);
    expect(schemas()[0].fileMatch).toEqual([STUB_MAPPING_FILE_MATCH]);
    expect(fake.jsonDefaults.diagnosticsOptions["validate"]).toBeTrue();
    expect(fake.jsonDefaults.diagnosticsOptions["enableSchemaRequest"]).toBeFalse();
  });

  it("narrows the schema to a single stub mapping, the editor never shows a list", async () => {
    const registering = service.register(fake.monacoApi.json);
    http.expectOne(STUB_MAPPING_SCHEMA_URL).flush(generatedSchema);
    await registering;

    const schema = schemas()[0].schema;
    expect(schema["$ref"]).toBe("#/definitions/stub-mapping");
    expect(schema["oneOf"]).toBeUndefined();
    expect(schema["definitions"]).toEqual(generatedSchema.definitions);
  });

  it("keeps schemas registered by others", async () => {
    fake.jsonDefaults.diagnosticsOptions = { validate: true, schemas: [{ uri: "other", fileMatch: ["x"] }] };

    const registering = service.register(fake.monacoApi.json);
    http.expectOne(STUB_MAPPING_SCHEMA_URL).flush(generatedSchema);
    await registering;

    expect(schemas().map(s => s.uri)).toEqual(["other", STUB_MAPPING_SCHEMA_URI]);
  });

  it("fetches and registers only once for many editors", async () => {
    const first = service.register(fake.monacoApi.json);
    const second = service.register(fake.monacoApi.json);
    http.expectOne(STUB_MAPPING_SCHEMA_URL).flush(generatedSchema);

    expect(await first).toBeTrue();
    expect(await second).toBeTrue();
    expect(fake.jsonDefaults.setCalls).toBe(1);
  });

  it("leaves the editor without schema when the asset is missing (dev build without Gradle)", async () => {
    const registering = service.register(fake.monacoApi.json);
    http.expectOne(STUB_MAPPING_SCHEMA_URL).flush("not found", { status: 404, statusText: "Not Found" });

    expect(await registering).toBeFalse();
    expect(fake.jsonDefaults.setCalls).toBe(0);
  });
});
