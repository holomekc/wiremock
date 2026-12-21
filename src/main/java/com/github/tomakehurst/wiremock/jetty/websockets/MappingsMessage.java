/*
 * Copyright (C) 2026 Thomas Akehurst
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
package com.github.tomakehurst.wiremock.jetty.websockets;

import static java.util.stream.Collectors.toList;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.github.tomakehurst.wiremock.common.Json;
import com.github.tomakehurst.wiremock.common.JsonException;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * GUI event telling which stub mappings changed, e.g. {@code
 * {"type":"mappings","action":"edit","ids":["..."]}}. Without ids the GUI reloads all mappings.
 */
public final class MappingsMessage {

  public enum Action {
    ADD,
    EDIT,
    REMOVE,
    RESET,
    IMPORT,
    SAVE;

    String jsonName() {
      return name().toLowerCase(Locale.ROOT);
    }
  }

  private final String message;

  private MappingsMessage(String message) {
    this.message = message;
  }

  public static MappingsMessage of(Action action) {
    return of(action, Collections.emptyList());
  }

  public static MappingsMessage of(Action action, UUID id) {
    return of(action, Collections.singletonList(id));
  }

  public static MappingsMessage of(Action action, Collection<UUID> ids) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("type", Message.MAPPINGS.getMessage());
    json.put("action", action.jsonName());
    List<String> knownIds =
        ids.stream().filter(Objects::nonNull).map(UUID::toString).collect(toList());
    if (!knownIds.isEmpty()) {
      json.put("ids", knownIds);
    }
    try {
      return new MappingsMessage(Json.getObjectMapper().writeValueAsString(json));
    } catch (JsonProcessingException e) {
      throw JsonException.fromJackson(e);
    }
  }

  public String getMessage() {
    return message;
  }
}
