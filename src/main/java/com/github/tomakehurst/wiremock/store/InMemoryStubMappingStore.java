/*
 * Copyright (C) 2022-2026 Thomas Akehurst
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
package com.github.tomakehurst.wiremock.store;

import com.github.tomakehurst.wiremock.stubbing.SortedConcurrentMappingSet;
import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.wiremock.annotations.Beta;

@Beta(justification = "Externalized State API: https://github.com/wiremock/wiremock/issues/2144")
public class InMemoryStubMappingStore implements StubMappingStore {

  private final SortedConcurrentMappingSet mappings = new SortedConcurrentMappingSet();
  // Index for lookups by ID, which would otherwise be linear (O(n^2) when loading or importing
  // stubs). Modifications are synchronized to keep it consistent with the sorted set, reads are
  // lock-free.
  private final Map<UUID, StubMapping> mappingsById = new ConcurrentHashMap<>();

  @Override
  public Optional<StubMapping> get(UUID id) {
    if (id == null) {
      return Optional.empty();
    }
    return Optional.ofNullable(mappingsById.get(id));
  }

  @Override
  public synchronized void remove(StubMapping stubMapping) {
    // Same semantics as SortedConcurrentMappingSet.remove: by ID if a stub with that ID exists,
    // otherwise all stubs with an equal request pattern.
    final UUID id = stubMapping.getUuid();
    final boolean existsById = id != null && mappingsById.containsKey(id);
    if (!mappings.remove(stubMapping)) {
      return;
    }

    if (existsById) {
      mappingsById.remove(id);
    } else {
      mappingsById
          .values()
          .removeIf(mapping -> stubMapping.getRequest().equals(mapping.getRequest()));
    }
  }

  @Override
  public synchronized void clear() {
    mappings.clear();
    mappingsById.clear();
  }

  @Override
  public Stream<StubMapping> getAll() {
    return mappings.stream();
  }

  @Override
  public synchronized void add(StubMapping stubMapping) {
    mappings.add(stubMapping);
    index(stubMapping);
  }

  @Override
  public synchronized void replace(StubMapping existing, StubMapping updated) {
    if (mappings.replace(existing, updated)) {
      index(updated);
      final UUID existingId = existing.getId();
      if (existingId != null && !existingId.equals(updated.getId())) {
        mappingsById.remove(existingId, existing);
      }
    }
  }

  private void index(StubMapping stubMapping) {
    final UUID id = stubMapping.getId();
    if (id != null) {
      mappingsById.put(id, stubMapping);
    }
  }
}
