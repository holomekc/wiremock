/*
 * Copyright (C) 2016-2026 Thomas Akehurst
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.github.tomakehurst.wiremock.standalone;

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.testsupport.TestFiles.filePath;
import static java.util.Arrays.asList;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.fail;

import com.github.tomakehurst.wiremock.common.ClasspathFileSource;
import com.github.tomakehurst.wiremock.common.Metadata;
import com.github.tomakehurst.wiremock.common.NotWritableException;
import com.github.tomakehurst.wiremock.common.SingleRootFileSource;
import com.github.tomakehurst.wiremock.common.filemaker.FilenameMaker;
import com.github.tomakehurst.wiremock.stubbing.InMemoryStubMappings;
import com.github.tomakehurst.wiremock.stubbing.StoreBackedStubMappings;
import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class JsonFileMappingsSourceTest {

  @TempDir public File tempDir;

  StoreBackedStubMappings stubMappings;
  JsonFileMappingsSource source;
  File stubMappingFile;

  @BeforeEach
  public void init() throws Exception {
    stubMappings = new InMemoryStubMappings();
  }

  private void configureWithMultipleMappingFile() throws Exception {
    stubMappingFile = File.createTempFile("multi", ".json", tempDir);
    Files.copy(
        Paths.get(filePath("multi-stub/multi.json")),
        stubMappingFile.toPath(),
        StandardCopyOption.REPLACE_EXISTING);
    load();
  }

  private void configureWithSingleMappingFile() throws Exception {
    stubMappingFile = File.createTempFile("single", ".json", tempDir);
    Files.copy(
        Paths.get(filePath("multi-stub/single.json")),
        stubMappingFile.toPath(),
        StandardCopyOption.REPLACE_EXISTING);
    load();
  }

  private void load() {
    source = new JsonFileMappingsSource(new SingleRootFileSource(tempDir), new FilenameMaker());
    source.loadMappingsInto(stubMappings);
  }

  @Test
  void loadsMappingsViaClasspathFileSource() {
    ClasspathFileSource fileSource = new ClasspathFileSource("jar-filesource");
    JsonFileMappingsSource source = new JsonFileMappingsSource(fileSource, new FilenameMaker());
    StoreBackedStubMappings stubMappings = new InMemoryStubMappings();

    source.loadMappingsInto(stubMappings);

    List<StubMapping> allMappings = stubMappings.getAll();
    assertThat(allMappings, hasSize(2));

    List<String> mappingRequestUrls =
        asList(allMappings.get(0).getRequest().getUrl(), allMappings.get(1).getRequest().getUrl());
    assertThat(mappingRequestUrls, is(asList("/second_test", "/test")));
  }

  @Test
  void loadsAndRemovesMappingWithoutId() throws Exception {
    Files.writeString(
        new File(tempDir, "no-id.json").toPath(),
        "{ \"id\": null, \"request\": { \"url\": \"/no-id\" },"
            + " \"response\": { \"status\": 200 } }");
    load();

    List<StubMapping> allMappings = stubMappings.getAll();
    assertThat(allMappings, hasSize(1));
    assertThat(allMappings.get(0).getId(), is(nullValue()));

    source.remove(allMappings.get(0));

    assertThat(new File(tempDir, "no-id.json").exists(), is(false));
  }

  @Test
  void stubMappingFilesAreWrittenWithInsertionIndex() throws Exception {
    JsonFileMappingsSource source =
        new JsonFileMappingsSource(new SingleRootFileSource(tempDir), new FilenameMaker());

    StubMapping stub = get("/saveable").willReturn(ok()).build();
    source.save(stub);

    File savedFile = Objects.requireNonNull(tempDir.listFiles())[0];
    String savedStub = Files.readString(savedFile.toPath());

    assertThat(savedStub, containsString("\"insertionIndex\" : 0"));
  }

  @Test
  void stubMappingFilesWithOwnFileTemplateFormat() {
    JsonFileMappingsSource source =
        new JsonFileMappingsSource(
            new SingleRootFileSource(tempDir),
            new FilenameMaker("{{{request.method}}}-{{{request.url}}}.json"));

    StubMapping stub = get("/saveable").willReturn(ok()).build();
    source.save(stub);

    File savedFile = Objects.requireNonNull(tempDir.listFiles())[0];

    assertEquals("get-saveable.json", savedFile.getName());
  }

  @Test
  void refusesToRemoveStubMappingContainedInMultiFile() throws Exception {
    configureWithMultipleMappingFile();

    StubMapping firstStub = stubMappings.getAll().get(0);

    try {
      source.remove(firstStub);
      fail("Expected an exception to be thrown");
    } catch (Exception e) {
      assertThat(e, Matchers.instanceOf(NotWritableException.class));
      assertThat(
          e.getMessage(),
          is(
              "Stubs loaded from multi-mapping files are read-only, and therefore cannot be removed"));
    }

    assertThat(stubMappingFile.exists(), is(true));
  }

  @Test
  void refusesToRemoveAllWhenMultiMappingFilesArePresent() throws Exception {
    configureWithMultipleMappingFile();

    try {
      source.removeAll();
      fail("Expected an exception to be thrown");
    } catch (Exception e) {
      assertThat(e, Matchers.instanceOf(NotWritableException.class));
      assertThat(
          e.getMessage(),
          is(
              "Some stubs were loaded from multi-mapping files which are read-only, so remove all cannot be performed"));
    }

    assertThat(stubMappingFile.exists(), is(true));
  }

  @Test
  void refusesToSaveStubMappingOriginallyLoadedFromMultiMappingFile() throws Exception {
    configureWithMultipleMappingFile();

    StubMapping firstStub = stubMappings.getAll().get(0);

    try {
      source.save(firstStub);
      fail("Expected an exception to be thrown");
    } catch (Exception e) {
      assertThat(e, Matchers.instanceOf(NotWritableException.class));
      assertThat(
          e.getMessage(),
          is("Stubs loaded from multi-mapping files are read-only, and therefore cannot be saved"));
    }

    assertThat(stubMappingFile.exists(), is(true));
  }

  @Test
  void savesStubMappingOriginallyLoadedFromSingleMappingFile() throws Exception {
    configureWithSingleMappingFile();

    StubMapping firstStub = stubMappings.getAll().get(0);
    firstStub.setName("New name");
    source.save(firstStub);

    assertThat(Files.readString(stubMappingFile.toPath()), containsString("New name"));
  }

  @Test
  void removesStubMappingOriginallyLoadedFromSingleMappingFile() throws Exception {
    configureWithSingleMappingFile();

    StubMapping firstStub = stubMappings.getAll().get(0);
    source.remove(firstStub);

    assertThat(stubMappingFile.exists(), is(false));
  }

  @Test
  void movesMappingFileWhenGuiFolderChanges() throws Exception {
    JsonFileMappingsSource source = newSource();
    StubMapping stub = stubInFolder("/some/path");
    source.save(stub);
    File originalFile = singleMappingFile();
    assertThat(originalFile.getParentFile(), is(new File(tempDir, "some/path")));

    setFolder(stub, "/another/path");
    source.save(stub);

    File movedFile = singleMappingFile();
    assertThat(movedFile.getParentFile(), is(new File(tempDir, "another/path")));
    assertThat(movedFile.getName(), is(originalFile.getName()));
    assertThat(originalFile.exists(), is(false));
  }

  @Test
  void movedMappingIsLoadedOnceFromNewFolderAfterRestart() throws Exception {
    JsonFileMappingsSource source = newSource();
    StubMapping stub = stubInFolder("/some/path");
    source.save(stub);
    setFolder(stub, "/another/path");
    source.save(stub);

    load();

    assertThat(stubMappings.getAll(), hasSize(1));
    assertThat(folderOf(stubMappings.getAll().get(0)), is("/another/path"));
  }

  @Test
  void movesMappingFileLoadedFromDiskWhenGuiFolderChanges() throws Exception {
    newSource().save(stubInFolder("/some/path"));
    File originalFile = singleMappingFile();

    load();
    StubMapping loaded = stubMappings.getAll().get(0);
    setFolder(loaded, "/another/path");
    source.save(loaded);

    File movedFile = singleMappingFile();
    assertThat(movedFile.getParentFile(), is(new File(tempDir, "another/path")));
    assertThat(movedFile.getName(), is(originalFile.getName()));
    assertThat(originalFile.exists(), is(false));
  }

  @Test
  void movesMappingFileToRootWhenGuiFolderIsRemoved() throws Exception {
    JsonFileMappingsSource source = newSource();
    StubMapping stub = stubInFolder("/some/path");
    source.save(stub);
    File originalFile = singleMappingFile();

    stub.setMetadata(new Metadata());
    source.save(stub);

    File movedFile = singleMappingFile();
    assertThat(movedFile.getParentFile(), is(tempDir));
    assertThat(movedFile.getName(), is(originalFile.getName()));
  }

  @Test
  void keepsMappingFileInPlaceWhenGuiFolderIsUnchanged() throws Exception {
    newSource().save(stubInFolder("/some/path"));
    File originalFile = singleMappingFile();

    load();
    StubMapping loaded = stubMappings.getAll().get(0);
    loaded.setName("New name");
    source.save(loaded);

    assertThat(singleMappingFile(), is(originalFile));
    assertThat(Files.readString(originalFile.toPath()), containsString("New name"));
  }

  @Test
  void keepsMappingFileInSubdirectoryWithoutFolderMetadataInPlace() throws Exception {
    File subDir = new File(tempDir, "manual/dir");
    Files.createDirectories(subDir.toPath());
    File originalFile = new File(subDir, "my-stub.json");
    Files.copy(Paths.get(filePath("multi-stub/single.json")), originalFile.toPath());

    load();
    StubMapping loaded = stubMappings.getAll().get(0);
    loaded.setName("New name");
    source.save(loaded);

    assertThat(singleMappingFile(), is(originalFile));
  }

  @Test
  void keepsFileNameWhenRequestChanges() throws Exception {
    JsonFileMappingsSource source = newSource();
    StubMapping stub = stubInFolder("/some/path");
    source.save(stub);
    File originalFile = singleMappingFile();

    StubMapping edited = get("/changed").willReturn(ok()).build();
    edited.setId(stub.getId());
    edited.setMetadata(stub.getMetadata());
    source.save(edited);

    assertThat(singleMappingFile(), is(originalFile));
  }

  @Test
  void removesEmptyOldFoldersButKeepsNonEmptyOnesWhenMoving() throws Exception {
    JsonFileMappingsSource source = newSource();
    StubMapping moved = stubInFolder("/some/path/deep");
    StubMapping staying = stubInFolder("/some");
    source.save(moved);
    source.save(staying);

    setFolder(moved, "/another");
    source.save(moved);

    assertThat(new File(tempDir, "some/path").exists(), is(false));
    assertThat(new File(tempDir, "some").isDirectory(), is(true));
    assertThat(tempDir.isDirectory(), is(true));
  }

  private JsonFileMappingsSource newSource() {
    return new JsonFileMappingsSource(new SingleRootFileSource(tempDir), new FilenameMaker());
  }

  private static StubMapping stubInFolder(String folder) {
    StubMapping stub = get("/saveable").willReturn(ok()).build();
    setFolder(stub, folder);
    return stub;
  }

  private static void setFolder(StubMapping stub, String folder) {
    stub.setMetadata(new Metadata(Map.of("wiremock-gui", Map.of("folder", folder))));
  }

  private static String folderOf(StubMapping stub) {
    return (String) stub.getMetadata().getMap("wiremock-gui").get("folder");
  }

  private File singleMappingFile() throws Exception {
    try (Stream<java.nio.file.Path> files = Files.walk(tempDir.toPath())) {
      List<File> jsonFiles =
          files
              .filter(Files::isRegularFile)
              .map(java.nio.file.Path::toFile)
              .collect(Collectors.toList());
      assertThat(jsonFiles, hasSize(1));
      return jsonFiles.get(0);
    }
  }
}
