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
package com.github.tomakehurst.wiremock.gui.auth;

import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.AT;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.UP;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.UV;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.base64;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.bytes;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.ecKeys;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.random;
import static com.github.tomakehurst.wiremock.gui.auth.SoftwareAuthenticator.rsaKeys;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.github.tomakehurst.wiremock.common.Json;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PasskeyServiceTest {

  @TempDir Path dir;

  private final MutableClock clock = new MutableClock();
  private final RelyingParty rp = rp("localhost:8080");
  private final SoftwareAuthenticator device = SoftwareAuthenticator.ec();
  private AuthStore store;
  private PasskeyService service;

  @BeforeEach
  void init() {
    store = new AuthStore(dir, new PasswordHasher(1024, 1, 1), clock);
    store.createUser("alice", "a long password!", Role.ADMIN);
    store.createUser("bob", "a long password!", Role.READ_ONLY);
    service = new PasskeyService(store, clock);
  }

  // ---------------------------------------------------------------- options

  @Test
  void loginOptionsFollowTheContract() {
    JsonNode options = json(service.loginOptions(rp));

    assertThat(bytes(options, "challenge").length, is(32));
    assertThat(options.get("rpId").asText(), is("localhost"));
    assertThat(options.get("timeout").asInt(), is(300000));
    assertThat(options.get("userVerification").asText(), is("required"));
    assertThat(options.size(), is(4));
  }

  @Test
  void registrationOptionsFollowTheContract() {
    JsonNode options = json(service.registrationOptions("alice", rp));

    assertThat(bytes(options, "challenge").length, is(32));
    assertThat(options.get("rp").toString(), is("{\"id\":\"localhost\",\"name\":\"WireMock\"}"));
    assertThat(bytes(options.get("user"), "id").length, is(32));
    assertThat(options.get("user").get("name").asText(), is("alice"));
    assertThat(options.get("user").get("displayName").asText(), is("alice"));
    assertThat(
        options.get("pubKeyCredParams").toString(),
        is("[{\"type\":\"public-key\",\"alg\":-7},{\"type\":\"public-key\",\"alg\":-257}]"));
    assertThat(options.get("excludeCredentials").size(), is(0));
    assertThat(
        options.get("authenticatorSelection").toString(),
        is(
            "{\"residentKey\":\"required\",\"requireResidentKey\":true,"
                + "\"userVerification\":\"required\"}"));
    assertThat(options.get("attestation").asText(), is("none"));
    assertThat(options.get("timeout").asInt(), is(300000));
  }

  @Test
  void theUserHandleStaysTheSameAndExistingPasskeysAreExcluded() {
    JsonNode first = json(service.registrationOptions("alice", rp));
    service.register("alice", rp, device.register(first.get("challenge").asText(), "iPad"));
    JsonNode second = json(service.registrationOptions("alice", rp));

    assertThat(second.get("user").get("id"), is(first.get("user").get("id")));
    assertThat(store.user("alice").orElseThrow().userHandle(), is(handle(first)));
    assertThat(
        second.get("excludeCredentials").toString(),
        is("[{\"type\":\"public-key\",\"id\":\"" + device.id() + "\"}]"));
    assertThat(handle(json(service.registrationOptions("bob", rp))), not(handle(first)));
  }

  @Test
  void aUserWithTheMaximumOfPasskeysCanNotStartAnotherSetup() {
    for (int i = 0; i < 20; i++) {
      add("alice", SoftwareAuthenticator.ec());
    }

    AuthException e =
        assertThrows(AuthException.class, () -> service.registrationOptions("alice", rp));

    assertThat(e.status(), is(400));
  }

  // ---------------------------------------------------------------- registration

  @Test
  void registersAndLogsInWithAnEcKey() {
    device.signCount = 3;
    Passkey.PasskeyView view = service.register("alice", rp, registration("  iPad  "));

    assertThat(view.id(), is(device.id()));
    assertThat(view.name(), is("iPad"));
    assertThat(view.createdAt(), is("2026-12-21T10:00:00Z"));
    Passkey stored = store.user("alice").orElseThrow().passkey(device.id()).orElseThrow();
    assertThat(stored.rpId(), is("localhost"));
    assertThat(stored.signCount(), is(3L));
    assertThat(stored.algorithm(), is(-7));

    clock.advance(Duration.ofHours(1));
    device.signCount = 4;
    assertThat(service.login(rp, assertion()).username(), is("alice"));
    stored = store.user("alice").orElseThrow().passkey(device.id()).orElseThrow();
    assertThat(stored.signCount(), is(4L));
    assertThat(stored.lastUsedAt(), is("2026-12-21T11:00:00Z"));
  }

  @Test
  void registersAndLogsInWithAnRsaKey() {
    SoftwareAuthenticator rsa = SoftwareAuthenticator.rsa();
    add("bob", rsa);

    ObjectNode body = rsa.login(loginChallenge(), store.user("bob").orElseThrow().userHandle());

    assertThat(service.login(rp, body).username(), is("bob"));
  }

  @Test
  void countersUseAllFourBytes() {
    device.signCount = 0xFFFF_FFF0L;
    add("alice", device);
    device.signCount = 0xFFFF_FFF1L;

    service.login(rp, assertion());

    assertThat(
        store.user("alice").orElseThrow().passkey(device.id()).orElseThrow().signCount(),
        is(0xFFFF_FFF1L));
  }

  @Test
  void acceptsAMissingCrossOriginFlag() {
    device.crossOrigin = null;
    add("alice", device);

    assertThat(service.login(rp, assertion()).username(), is("alice"));
  }

  @Test
  void registrationRefusesWrongClientData() {
    refused("type", d -> d.type = "webauthn.get");
    refused("type", d -> d.type = "");
    refused("cross-origin", d -> d.crossOrigin = true);
    refused("cross-origin", d -> d.crossOrigin = "true");
    refused("origin", d -> d.origin = "http://localhost:9090");
    refused("origin", d -> d.origin = "https://evil.example");
    refused("origin", d -> d.origin = "null");
  }

  @Test
  void registrationRefusesWrongAuthenticatorData() {
    refused("another site", d -> d.rpId = "evil.example");
    refused("user presence", d -> d.flags = UV);
    refused("user verification", d -> d.flags = UP);
    refused("credential id", d -> d.credentialId = random(15));
    refused("credential id", d -> d.credentialId = new byte[0]);
    refused("credential id", d -> d.credentialId = random(1024));

    SoftwareAuthenticator longId = SoftwareAuthenticator.ec();
    longId.credentialId = random(1023);
    add("alice", longId);
    SoftwareAuthenticator shortId = SoftwareAuthenticator.ec();
    shortId.credentialId = random(16);
    add("alice", shortId);
  }

  @Test
  void registrationNeedsAttestedCredentialData() {
    ObjectNode body = registration("iPad");
    byte[] data = bytes(body, "authenticatorData");
    data[32] = (byte) (data[32] & ~AT);
    body.put("authenticatorData", base64(data));

    assertThat(refusal(body), containsString("no credential"));
  }

  @ParameterizedTest
  @ValueSource(ints = {0, 1, 32, 36, 37, 38, 53, 54, 55, 60, 86, 87})
  void registrationRefusesTruncatedAuthenticatorData(int length) {
    ObjectNode body = registration("iPad");
    body.put("authenticatorData", base64(Arrays.copyOf(bytes(body, "authenticatorData"), length)));

    assertThat(refusal(body), containsString("authenticator data"));
  }

  @Test
  void registrationRefusesWrongKeys() {
    refusedKey("algorithm", b -> b.put("publicKeyAlgorithm", -8));
    refusedKey("algorithm", b -> b.put("publicKeyAlgorithm", "-7"));
    refusedKey("algorithm", b -> b.put("publicKeyAlgorithm", 4294967289L));
    refusedKey("algorithm", b -> b.put("publicKeyAlgorithm", -7.5));
    refusedKey("algorithm", b -> b.remove("publicKeyAlgorithm"));
    refusedKey("public key", b -> b.remove("publicKey"));
    refusedKey("public key", b -> b.put("publicKey", ""));
    refusedKey("public key", b -> b.put("publicKey", "!!!"));
    refusedKey("public key", b -> b.put("publicKey", base64(random(91))));
    refusedKey("public key", b -> b.put("publicKeyAlgorithm", -257));
    refusedKey("P-256", b -> b.put("publicKey", spki(ecKeys("secp384r1"))));
    refusedKey("public key", b -> b.put("publicKey", spki(rsaKeys(2048))));
    refusedKey("RSA", b -> b.put("publicKey", spki(rsaKeys(1024))).put("publicKeyAlgorithm", -257));
    refusedKey(
        "public key",
        b -> {
          byte[] key = bytes(b, "publicKey");
          key[key.length - 1] ^= 1; // no longer a point of the curve
          b.put("publicKey", base64(key));
        });
  }

  @Test
  void registrationRefusesMalformedBodies() {
    for (String field : List.of("clientDataJSON", "authenticatorData")) {
      for (String value : Arrays.asList(null, "", "a", "!!!", "AAAA", "a b", "ä")) {
        assertThat(field + "=" + value, refusal(registration("iPad").put(field, value)), notNull());
      }
    }
    for (String json : List.of("[]", "1", "{", "null", "{}", "{\"challenge\":1}", "\"x\"")) {
      ObjectNode body = registration("iPad").put("clientDataJSON", base64(json.getBytes(UTF_8)));
      assertThat(json, refusal(body), notNull());
    }
    assertThat(refusal(Json.getObjectMapper().createObjectNode()), notNull());
  }

  @Test
  void registrationNeedsAName() {
    for (String name : Arrays.asList(null, "", "   ", "x".repeat(101))) {
      AuthException e =
          assertThrows(
              AuthException.class, () -> service.register("alice", rp, registration(name)));
      assertThat(e.status(), is(400));
      assertThat(e.getMessage(), is("Passkey name must have 1 to 100 characters"));
    }
    service.register("alice", rp, registration(" " + "x".repeat(100) + " "));
  }

  @Test
  void aCredentialCanBeRegisteredOnlyOnceOverAllUsers() {
    add("alice", device);

    AuthException e =
        assertThrows(
            AuthException.class,
            () ->
                service.register(
                    "bob", rp, device.register(registrationChallenge("bob"), "stolen")));

    assertThat(e.status(), is(409));
  }

  @Test
  void aRegistrationChallengeIsForOneUserOneUseAndFiveMinutes() {
    assertThat(
        refusal(device.register(registrationChallenge("bob"), "iPad")),
        containsString("challenge"));
    assertThat(refusal(device.register(loginChallenge(), "iPad")), containsString("challenge"));
    assertThat(refusal(device.register("unknown", "iPad")), containsString("challenge"));

    String expired = registrationChallenge("alice");
    clock.advance(Duration.ofMinutes(5));
    assertThat(refusal(device.register(expired, "iPad")), containsString("challenge"));

    String used = registrationChallenge("alice");
    ObjectNode wrong = device.register(used, "iPad");
    assertThat(refusal(wrong.put("authenticatorData", "!")), notNull());
    assertThat(refusal(device.register(used, "iPad")), containsString("challenge"));
  }

  // ---------------------------------------------------------------- login

  @Test
  void loginRefusesWrongClientData() {
    add("alice", device);

    loginRefused("type", d -> d.type = "webauthn.create");
    loginRefused("cross-origin", d -> d.crossOrigin = true);
    loginRefused("origin", d -> d.origin = "http://localhost:9090");
    loginRefused("origin", d -> d.origin = "https://evil.example");
    loginRefused("another site", d -> d.rpId = "evil.example");
    loginRefused("user presence", d -> d.flags = UV);
    loginRefused("user verification", d -> d.flags = UP);

    assertThat(service.login(rp, assertion()).username(), is("alice"));
  }

  @Test
  void loginRefusesUnknownCredentials() {
    add("alice", device);
    SoftwareAuthenticator other = SoftwareAuthenticator.ec();

    PasskeyRejectedException e = loginRefusal(other.login(loginChallenge(), aliceHandle()));

    assertThat(e.reason(), containsString("unknown passkey"));
    assertThat(e.username(), is(nullValue()));
  }

  @Test
  void loginRefusesTheUserHandleOfAnotherUser() {
    add("alice", device);
    add("bob", SoftwareAuthenticator.ec());
    String bobHandle = store.user("bob").orElseThrow().userHandle();

    for (String handle : List.of(bobHandle, "", "AAAA", "!!!")) {
      PasskeyRejectedException e = loginRefusal(device.login(loginChallenge(), handle));
      assertThat(e.reason(), containsString("user handle"));
      assertThat(e.username(), is("alice"));
    }
    ObjectNode number = device.login(loginChallenge(), null).put("userHandle", 1);
    assertThat(loginRefusal(number).reason(), containsString("user handle"));

    assertThat(service.login(rp, device.login(loginChallenge(), null)).username(), is("alice"));
  }

  @Test
  void loginRefusesWrongSignatures() {
    add("alice", device);
    SoftwareAuthenticator other = SoftwareAuthenticator.ec();
    other.credentialId = device.credentialId;

    assertThat(
        loginRefusal(other.login(loginChallenge(), aliceHandle())).reason(),
        containsString("signature"));
    for (String signature : Arrays.asList(null, "", "!!!", "AAAA", "MAYCAQACAQA")) {
      assertThat(
          signature,
          loginRefusal(assertion().put("signature", signature)).reason(),
          containsString("signature"));
    }

    // signed data exchanged afterwards
    device.signCount = 1;
    byte[] newer = device.authenticatorData(UP | UV);
    device.signCount = 0;
    assertThat(
        loginRefusal(assertion().put("authenticatorData", base64(newer))).reason(),
        containsString("signature"));
    ObjectNode first = assertion();
    ObjectNode second = assertion();
    first.set("clientDataJSON", second.get("clientDataJSON"));
    assertThat(loginRefusal(first).reason(), containsString("signature"));
  }

  @Test
  void loginRefusesPasskeysOfAnotherHostName() {
    add("alice", device);
    device.at("mock.example.com", "https://mock.example.com");

    PasskeyRejectedException e =
        assertThrows(
            PasskeyRejectedException.class,
            () -> service.login(rp("mock.example.com"), assertion()));

    assertThat(e.reason(), containsString("another host name"));
  }

  @Test
  void loginRefusesCountersThatDoNotGrow() {
    device.signCount = 5;
    add("alice", device);

    loginRefused("sign counter", d -> {});
    loginRefused("sign counter", d -> d.signCount = 4);
    loginRefused("sign counter", d -> d.signCount = 0);
    device.signCount = 6;
    service.login(rp, assertion());
    loginRefused("sign counter", d -> {});
  }

  @Test
  void loginRefusesMalformedBodies() {
    add("alice", device);
    for (String field : List.of("id", "clientDataJSON", "authenticatorData")) {
      for (String value : Arrays.asList(null, "", "a", "!!!", "AAAA", "ä")) {
        assertThat(
            field + "=" + value, loginRefusal(assertion().put(field, value)).reason(), notNull());
      }
    }
    for (int length : new int[] {0, 31, 32, 33, 36}) {
      byte[] data = Arrays.copyOf(device.authenticatorData(UP | UV), length);
      assertThat(
          loginRefusal(assertion().put("authenticatorData", base64(data))).reason(),
          containsString("authenticator data"));
    }
    for (String json : List.of("[]", "1", "{", "null", "{}", "{\"challenge\":1}")) {
      assertThat(
          loginRefusal(assertion().put("clientDataJSON", base64(json.getBytes(UTF_8)))).reason(),
          notNull());
    }
    assertThat(loginRefusal(Json.getObjectMapper().createObjectNode()).reason(), notNull());
  }

  @Test
  void aLoginChallengeIsForOneUseAndFiveMinutes() {
    add("alice", device);

    ObjectNode replayed = assertion();
    service.login(rp, replayed);
    assertThat(loginRefusal(replayed).reason(), containsString("challenge"));

    String used = loginChallenge();
    loginRefusal(device.login(used, aliceHandle()).put("signature", "AAAA"));
    assertThat(
        loginRefusal(device.login(used, aliceHandle())).reason(), containsString("challenge"));

    assertThat(
        loginRefusal(device.login(registrationChallenge("alice"), aliceHandle())).reason(),
        containsString("challenge"));
    ObjectNode late = assertion();
    clock.advance(Duration.ofMinutes(5));
    assertThat(loginRefusal(late).reason(), containsString("challenge"));
  }

  @Test
  void removedPasskeysDoNotLogIn() {
    add("alice", device);
    store.removePasskey("alice", device.id());

    assertThat(
        loginRefusal(device.login(loginChallenge(), null)).reason(),
        containsString("unknown passkey"));
  }

  // ---------------------------------------------------------------- helpers

  private void add(String username, SoftwareAuthenticator authenticator) {
    service.register(
        username, rp, authenticator.register(registrationChallenge(username), "a passkey"));
  }

  private String registrationChallenge(String username) {
    return json(service.registrationOptions(username, rp)).get("challenge").asText();
  }

  private String loginChallenge() {
    return json(service.loginOptions(rp)).get("challenge").asText();
  }

  private ObjectNode registration(String name) {
    return device.register(registrationChallenge("alice"), name);
  }

  private ObjectNode assertion() {
    return device.login(loginChallenge(), aliceHandle());
  }

  private String aliceHandle() {
    return store.user("alice").orElseThrow().userHandle();
  }

  private void refused(String reason, Consumer<SoftwareAuthenticator> change) {
    SoftwareAuthenticator changed = SoftwareAuthenticator.ec();
    change.accept(changed);
    assertThat(
        refusal(changed.register(registrationChallenge("alice"), "iPad")), containsString(reason));
  }

  private void refusedKey(String reason, Consumer<ObjectNode> change) {
    ObjectNode body = registration("iPad");
    change.accept(body);
    assertThat(refusal(body), containsString(reason));
  }

  /** The reason why the registration for alice is refused. */
  private String refusal(ObjectNode body) {
    PasskeyRejectedException e =
        assertThrows(PasskeyRejectedException.class, () -> service.register("alice", rp, body));
    assertThat(e.status(), is(400));
    assertThat(e.getMessage(), is("Passkey not accepted: " + e.reason()));
    assertThat(store.hasPasskeys(), is(false));
    return e.reason();
  }

  private void loginRefused(String reason, Consumer<SoftwareAuthenticator> change) {
    SoftwareAuthenticator changed = new SoftwareAuthenticator(device.algorithm, device.keys);
    changed.credentialId = device.credentialId;
    changed.signCount = device.signCount;
    change.accept(changed);
    PasskeyRejectedException e = loginRefusal(changed.login(loginChallenge(), aliceHandle()));
    assertThat(e.reason(), containsString(reason));
  }

  private PasskeyRejectedException loginRefusal(ObjectNode body) {
    return assertThrows(PasskeyRejectedException.class, () -> service.login(rp, body));
  }

  private static org.hamcrest.Matcher<Object> notNull() {
    return notNullValue();
  }

  private static String spki(java.security.KeyPair keys) {
    return base64(keys.getPublic().getEncoded());
  }

  private static String handle(JsonNode options) {
    return options.get("user").get("id").asText();
  }

  private static RelyingParty rp(String host) {
    return RelyingParty.of(host, List.of()).orElseThrow();
  }

  private static JsonNode json(Object value) {
    return Json.node(Json.write(value));
  }
}
