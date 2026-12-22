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
package com.github.tomakehurst.wiremock.store;

import static com.github.tomakehurst.wiremock.testsupport.MockRequestBuilder.aRequest;
import static com.github.tomakehurst.wiremock.verification.LoggedRequest.createFrom;
import static java.util.stream.Collectors.toList;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

import com.github.tomakehurst.wiremock.http.ResponseDefinition;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import com.github.tomakehurst.wiremock.verification.RequestJournal;
import com.github.tomakehurst.wiremock.verification.StoreBackedRequestJournal;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class InMemoryRequestJournalStoreTest {

  private final InMemoryRequestJournalStore store = new InMemoryRequestJournalStore();

  @Test
  void returnsEventsNewestFirst() {
    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    ServeEvent three = event("/three");

    store.add(one);
    store.add(two);
    store.add(three);

    assertThat(store.getAll().collect(toList()), is(List.of(three, two, one)));
    assertThat(
        store.getAllKeys().collect(toList()), is(List.of(three.getId(), two.getId(), one.getId())));
  }

  @Test
  void removeLastRemovesTheOldestEvent() {
    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    store.add(one);
    store.add(two);

    store.removeLast();

    assertThat(store.getAll().collect(toList()), is(List.of(two)));
    assertThat(store.get(one.getId()), is(Optional.empty()));
  }

  @Test
  void putReplacesAnExistingEventInPlace() {
    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    store.add(one);
    store.add(two);

    ServeEvent completed = one.withResponseDefinition(ResponseDefinition.ok());
    store.put(one.getId(), completed);

    assertThat(store.getAll().collect(toList()), is(List.of(two, completed)));
    assertThat(store.get(one.getId()), is(Optional.of(completed)));
  }

  @Test
  void putIgnoresEventsThatAreNotInTheJournal() {
    ServeEvent unknown = event("/unknown");

    store.put(unknown.getId(), unknown);

    assertThat(store.get(unknown.getId()), is(Optional.empty()));
    assertThat(store.getAll().count(), is(0L));
  }

  @Test
  void putDoesNotResurrectARemovedEvent() {
    ServeEvent one = event("/one");
    store.add(one);
    store.remove(one.getId());

    store.put(one.getId(), one);

    assertThat(store.get(one.getId()), is(Optional.empty()));
    assertThat(store.getAll().count(), is(0L));
  }

  @Test
  void removeRemovesAllOccurrencesAndKeepsTheOrderOfTheOthers() {
    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    ServeEvent three = event("/three");
    store.add(one);
    store.add(two);
    store.add(one);
    store.add(three);

    store.remove(one.getId());

    assertThat(store.getAll().collect(toList()), is(List.of(three, two)));
  }

  @Test
  void sizeTracksAllModifications() {
    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    ServeEvent three = event("/three");

    assertThat(store.size(), is(0));
    store.add(one);
    store.add(two);
    store.add(three);
    assertThat(store.size(), is(3));

    store.put(two.getId(), two);
    assertThat(store.size(), is(3));

    store.removeLast();
    assertThat(store.size(), is(2));

    store.remove(three.getId());
    assertThat(store.size(), is(1));

    store.remove(UUID.randomUUID());
    store.removeLast();
    store.removeLast();
    assertThat(store.size(), is(0));

    store.add(one);
    store.add(two);
    store.clear();
    assertThat(store.size(), is(0));
    assertThat(store.getAll().count(), is(0L));
  }

  @Test
  void sizeCountsDuplicateEvents() {
    ServeEvent one = event("/one");
    store.add(one);
    store.add(one);

    assertThat(store.size(), is(2));
    assertThat(store.getAll().count(), is(2L));
  }

  @Test
  void journalWithMaxEntriesDoesNotScanTheStoreOnEveryRequest() {
    InMemoryRequestJournalStore scanDetectingStore =
        new InMemoryRequestJournalStore() {
          @Override
          public Stream<UUID> getAllKeys() {
            throw new AssertionError("getAllKeys() must not be used to determine the size");
          }
        };
    RequestJournal journal =
        new StoreBackedRequestJournal(2, Collections.emptyMap(), scanDetectingStore);

    ServeEvent one = event("/one");
    ServeEvent two = event("/two");
    ServeEvent three = event("/three");
    journal.requestReceived(one);
    journal.requestReceived(two);
    journal.requestReceived(three);

    assertThat(journal.getAllServeEvents(), is(List.of(three, two)));
  }

  private static ServeEvent event(String url) {
    return ServeEvent.of(createFrom(aRequest().withUrl(url).build()));
  }
}
