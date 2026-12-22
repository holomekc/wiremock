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

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.jetty.websockets.MappingsMessage.Action;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MappingsMessageTest {

  private static final UUID ID_1 = UUID.fromString("c0ffee00-0000-0000-0000-000000000001");
  private static final UUID ID_2 = UUID.fromString("c0ffee00-0000-0000-0000-000000000002");

  @Test
  void singleIdChange() {
    assertThat(
        MappingsMessage.of(Action.ADD, ID_1).getMessage(),
        is("{\"type\":\"mappings\",\"action\":\"add\",\"ids\":[\"" + ID_1 + "\"]}"));
  }

  @Test
  void multipleIds() {
    assertThat(
        MappingsMessage.of(Action.REMOVE, Arrays.asList(ID_1, ID_2)).getMessage(),
        is(
            "{\"type\":\"mappings\",\"action\":\"remove\",\"ids\":[\""
                + ID_1
                + "\",\""
                + ID_2
                + "\"]}"));
  }

  @Test
  void bulkActionsCarryNoIds() {
    assertThat(
        MappingsMessage.of(Action.IMPORT).getMessage(),
        is("{\"type\":\"mappings\",\"action\":\"import\"}"));
    assertThat(
        MappingsMessage.of(Action.RESET).getMessage(),
        is("{\"type\":\"mappings\",\"action\":\"reset\"}"));
  }

  @Test
  void unknownIdsAreLeftOut() {
    assertThat(
        MappingsMessage.of(Action.EDIT, (UUID) null).getMessage(),
        is("{\"type\":\"mappings\",\"action\":\"edit\"}"));
  }
}
