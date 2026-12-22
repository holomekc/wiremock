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

import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.ok;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static java.util.stream.Collectors.toList;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.lessThan;

import com.github.tomakehurst.wiremock.stubbing.StubMapping;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class InMemoryStubMappingStoreTest {

  private final InMemoryStubMappingStore store = new InMemoryStubMappingStore();

  @Test
  void findsAddedStubById() {
    StubMapping one = stub("/one");
    StubMapping two = stub("/two");
    store.add(one);
    store.add(two);

    assertThat(store.get(one.getId()), is(Optional.of(one)));
    assertThat(store.get(two.getId()), is(Optional.of(two)));
    assertThat(store.get(UUID.randomUUID()), is(Optional.empty()));
  }

  @Test
  void returnsEmptyForNullId() {
    store.add(stub("/one"));

    assertThat(store.get((UUID) null), is(Optional.empty()));
  }

  @Test
  void acceptsStubWithoutId() {
    StubMapping withoutId = stub("/no-id");
    withoutId.setId(null);
    StubMapping withId = stub("/with-id");
    store.add(withoutId);
    store.add(withId);

    assertThat(store.get(withId.getId()), is(Optional.of(withId)));
    assertThat(store.getAll().count(), is(2L));

    store.remove(withoutId);

    assertThat(store.getAll().collect(toList()), is(List.of(withId)));
  }

  @Test
  void doesNotFindRemovedStub() {
    StubMapping one = stub("/one");
    StubMapping two = stub("/two");
    store.add(one);
    store.add(two);

    store.remove(one);

    assertThat(store.get(one.getId()), is(Optional.empty()));
    assertThat(store.get(two.getId()), is(Optional.of(two)));
    assertThat(store.getAll().collect(toList()), is(List.of(two)));
  }

  @Test
  void doesNotFindStubRemovedById() {
    StubMapping one = stub("/one");
    store.add(one);

    store.remove(one.getId());

    assertThat(store.get(one.getId()), is(Optional.empty()));
    assertThat(store.getAll().count(), is(0L));
  }

  @Test
  void doesNotFindStubRemovedByRequestPatternWhenIdIsUnknown() {
    StubMapping one = stub("/one");
    StubMapping two = stub("/two");
    store.add(one);
    store.add(two);

    StubMapping sameRequestOtherId = stub("/one");
    store.remove(sameRequestOtherId);

    assertThat(store.get(one.getId()), is(Optional.empty()));
    assertThat(store.get(two.getId()), is(Optional.of(two)));
    assertThat(store.getAll().collect(toList()), is(List.of(two)));
  }

  @Test
  void findsReplacementById() {
    StubMapping original = stub("/one");
    store.add(original);

    StubMapping updated = stub("/updated");
    updated.setId(original.getId());
    updated.setInsertionIndex(original.getInsertionIndex());
    store.replace(original, updated);

    assertThat(store.get(original.getId()), is(Optional.of(updated)));
    assertThat(store.getAll().collect(toList()), is(List.of(updated)));
  }

  @Test
  void doesNotFindAnythingAfterClear() {
    StubMapping one = stub("/one");
    store.add(one);

    store.clear();

    assertThat(store.get(one.getId()), is(Optional.empty()));
    assertThat(store.getAll().count(), is(0L));
  }

  @Test
  void getByIdDoesNotScanAllStubs() {
    AtomicInteger idReads = new AtomicInteger();
    for (int i = 0; i < 1000; i++) {
      store.add(new IdReadCountingStubMapping(stub("/" + i), idReads));
    }
    UUID oldest = store.getAll().reduce((first, second) -> second).orElseThrow().getUuid();
    idReads.set(0);

    store.get(oldest);

    assertThat(idReads.get(), is(lessThan(10)));
  }

  private static StubMapping stub(String url) {
    return get(urlEqualTo(url)).willReturn(ok()).build();
  }

  private static class IdReadCountingStubMapping extends StubMapping {
    private final AtomicInteger idReads;

    IdReadCountingStubMapping(StubMapping source, AtomicInteger idReads) {
      super(source.getRequest(), source.getResponse());
      setUuid(source.getUuid());
      this.idReads = idReads;
    }

    @Override
    public UUID getId() {
      idReads.incrementAndGet();
      return super.getId();
    }
  }
}
