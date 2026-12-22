/*
 * Copyright (C) 2011-2026 Thomas Akehurst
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

import static com.github.tomakehurst.wiremock.common.AbstractFileSource.byFileExtension;
import static com.github.tomakehurst.wiremock.common.Exceptions.throwUnchecked;
import static com.github.tomakehurst.wiremock.common.Json.writePrivate;

import com.github.tomakehurst.wiremock.common.*;
import com.github.tomakehurst.wiremock.common.filemaker.FilenameMaker;
import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import com.github.tomakehurst.wiremock.stubbing.StubMappingCollection;
import com.github.tomakehurst.wiremock.stubbing.StubMappings;
import java.io.File;
import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

public class JsonFileMappingsSource implements MappingsSource {

  private static final String WIREMOCK_GUI_KEY = "wiremock-gui";
  private static final String DIR_KEY = "folder";

  private final FileSource mappingsFileSource;
  private final Map<UUID, StubMappingFileMetadata> fileNameMap;
  private final FilenameMaker filenameMaker;

  public JsonFileMappingsSource(FileSource mappingsFileSource, FilenameMaker filenameMaker) {
    this.mappingsFileSource = mappingsFileSource;
    this.filenameMaker = Objects.requireNonNullElseGet(filenameMaker, FilenameMaker::new);
    // Synchronized instead of ConcurrentHashMap: mappings loaded from files may have a null ID.
    fileNameMap = Collections.synchronizedMap(new HashMap<>());
  }

  @Override
  public void save(List<StubMapping> stubMappings) {
    for (StubMapping mapping : stubMappings) {
      if (mapping != null && mapping.isDirty()) {
        save(mapping);
      }
    }
  }

  @Override
  public void save(StubMapping stubMapping) {
    // The gui folder definition is used as sub directory of the root. The file name is only
    // generated on the first save, afterwards the file keeps its name and is moved whenever the
    // folder definition changes.
    final String folder = normalizeFolder(getFolderDefinition(stubMapping));
    final StubMappingFileMetadata existingFileMetadata = fileNameMap.get(stubMapping.getId());
    final StubMappingFileMetadata fileMetadata;
    if (existingFileMetadata == null) {
      fileMetadata =
          new StubMappingFileMetadata(
              pathInFolder(folder, filenameMaker.filenameFor(stubMapping)), false);
    } else if (existingFileMetadata.multi) {
      throw new NotWritableException(
          "Stubs loaded from multi-mapping files are read-only, and therefore cannot be saved");
    } else if (folder.equals(folderOf(existingFileMetadata.path))) {
      fileMetadata = existingFileMetadata;
    } else {
      fileMetadata =
          new StubMappingFileMetadata(
              pathInFolder(
                  folder, absolutePathOf(existingFileMetadata.path).getFileName().toString()),
              false);
    }

    mappingsFileSource.writeTextFile(fileMetadata.path, writePrivate(stubMapping));
    final boolean moved = existingFileMetadata != null && fileMetadata != existingFileMetadata;
    if (moved) {
      deleteMovedFile(existingFileMetadata.path);
    }

    fileNameMap.put(stubMapping.getId(), fileMetadata);
    stubMapping.setDirty(false);
  }

  private static String normalizeFolder(String folderDefinition) {
    if (folderDefinition == null) {
      return "";
    }
    return Arrays.stream(folderDefinition.split("[/\\\\]+"))
        .filter(segment -> !segment.isEmpty())
        .collect(Collectors.joining("/"));
  }

  private static String pathInFolder(String folder, String fileName) {
    return folder.isEmpty() ? fileName : folder + "/" + fileName;
  }

  private Path rootPath() {
    return Paths.get(mappingsFileSource.getPath()).toAbsolutePath().normalize();
  }

  private Path absolutePathOf(String path) {
    return rootPath().resolve(path).normalize();
  }

  /** The folder of a mapping file relative to the root, segments separated by '/'. */
  private String folderOf(String path) {
    final Path parent = absolutePathOf(path).getParent();
    if (parent == null || !parent.startsWith(rootPath())) {
      return null;
    }
    return StreamSupport.stream(rootPath().relativize(parent).spliterator(), false)
        .map(Path::toString)
        .filter(segment -> !segment.isEmpty())
        .collect(Collectors.joining("/"));
  }

  private void deleteMovedFile(String oldPath) {
    mappingsFileSource.deleteFile(oldPath);
    deleteEmptyParentDirectories(absolutePathOf(oldPath));
  }

  private void deleteEmptyParentDirectories(Path file) {
    final Path root = rootPath();
    Path dir = file.getParent();
    while (dir != null && dir.startsWith(root) && !dir.equals(root)) {
      final File[] content = dir.toFile().listFiles();
      if (content == null || content.length > 0 || !dir.toFile().delete()) {
        return;
      }
      dir = dir.getParent();
    }
  }

  @Override
  public void remove(StubMapping stubMapping) {
    StubMappingFileMetadata fileMetadata = fileNameMap.get(stubMapping.getId());
    if (fileMetadata.multi) {
      throw new NotWritableException(
          "Stubs loaded from multi-mapping files are read-only, and therefore cannot be removed");
    }

    mappingsFileSource.deleteFile(fileMetadata.path);
    fileNameMap.remove(stubMapping.getId());
  }

  @Override
  public void removeAll() {
    if (anyFilesAreMultiMapping()) {
      throw new NotWritableException(
          "Some stubs were loaded from multi-mapping files which are read-only, so remove all cannot be performed");
    }

    synchronized (fileNameMap) {
      for (StubMappingFileMetadata fileMetadata : fileNameMap.values()) {
        mappingsFileSource.deleteFile(fileMetadata.path);
      }
      fileNameMap.clear();
    }
  }

  private boolean anyFilesAreMultiMapping() {
    synchronized (fileNameMap) {
      return fileNameMap.values().stream().anyMatch(input -> input.multi);
    }
  }

  @Override
  public void loadMappingsInto(StubMappings stubMappings) {
    if (!mappingsFileSource.exists()) {
      return;
    }

    List<TextFile> mappingFiles =
        mappingsFileSource.listFilesRecursively().stream()
            .filter(byFileExtension("json"))
            .collect(Collectors.toList());
    for (TextFile mappingFile : mappingFiles) {
      try {
        StubMappingCollection stubCollection =
            Json.read(mappingFile.readContents(), StubMappingCollection.class);
        for (StubMapping mapping : stubCollection.getMappingOrMappings()) {
          mapping.setDirty(false);
          createGuiFolderStructure(mapping, mappingFile);
          stubMappings.addMapping(mapping);
          StubMappingFileMetadata fileMetadata =
              new StubMappingFileMetadata(mappingFile.getPath(), stubCollection.isMulti());
          fileNameMap.put(mapping.getId(), fileMetadata);
        }
      } catch (JsonException e) {
        throw new MappingFileException(mappingFile.getPath(), e.getErrors().first().getDetail());
      } catch (IOException e) {
        throwUnchecked(e);
      }
    }
  }

  private boolean hasFolderDefinition(final StubMapping mapping) {
    Metadata metadata = mapping.getMetadata();
    if (metadata == null) {
      return false;
    }

    return metadata.containsKey(WIREMOCK_GUI_KEY)
        && metadata.getMap(WIREMOCK_GUI_KEY).get(DIR_KEY) != null
        && metadata.getMap(WIREMOCK_GUI_KEY).get(DIR_KEY) instanceof String;
  }

  private String getFolderDefinition(final StubMapping mapping) {
    if (hasFolderDefinition(mapping)) {
      return (String) mapping.getMetadata().getMap(WIREMOCK_GUI_KEY).get(DIR_KEY);
    }
    return null;
  }

  private void createGuiFolderStructure(StubMapping mapping, TextFile mappingFile) {
    Metadata metadata = mapping.getMetadata();
    if (metadata == null) {
      metadata = new Metadata();
    } else if (hasFolderDefinition(mapping)) {
      // skip files which contain a folder definition already.
      // TODO: This allows async between folder definition and actual file. Not sure if good or bad
      // yet.
      return;
    }

    String path =
        mappingFile
            .getUri()
            .getSchemeSpecificPart()
            .replace(this.mappingsFileSource.getUri().getSchemeSpecificPart(), "")
            .replace(".json", "");
    final int index = path.lastIndexOf('/');
    if (index != -1) {
      path = "/" + path.substring(0, path.lastIndexOf('/'));
    } else {
      return;
    }

    LinkedHashMap<String, String> guiData = new LinkedHashMap<>();
    metadata.put(WIREMOCK_GUI_KEY, guiData);
    guiData.put(DIR_KEY, path);
    mapping.setMetadata(metadata);
  }

  private static class StubMappingFileMetadata {
    final String path;
    final boolean multi;

    public StubMappingFileMetadata(String path, boolean multi) {
      this.path = path;
      this.multi = multi;
    }
  }
}
