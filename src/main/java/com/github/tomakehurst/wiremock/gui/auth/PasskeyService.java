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

import static com.github.tomakehurst.wiremock.gui.auth.PasswordLoginMethod.text;
import static java.nio.charset.StandardCharsets.UTF_8;

import com.fasterxml.jackson.databind.JsonNode;
import com.github.tomakehurst.wiremock.common.Json;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Passkeys (WebAuthn): an optional login without user name, password and TOTP. The device checks
 * the user (user verification is required) and signs a challenge; the server checks the signature
 * with the public key stored when the passkey was added. The attestation (make of the device) is
 * not requested.
 */
class PasskeyService {

  static final String RP_NAME = "WireMock";
  static final Duration CHALLENGE_LIFETIME = Duration.ofMinutes(5);
  static final int MAX_LOGIN_CHALLENGES = 1000;
  static final int MAX_NAME_LENGTH = 100;

  private final AuthStore store;
  private final Clock clock;
  private final PasskeyChallenges challenges;

  PasskeyService(AuthStore store, Clock clock) {
    this.store = store;
    this.clock = clock;
    this.challenges = new PasskeyChallenges(CHALLENGE_LIFETIME, MAX_LOGIN_CHALLENGES, clock);
  }

  // ---------------------------------------------------------------- login

  /** The options for {@code navigator.credentials.get()}. */
  Map<String, Object> loginOptions(RelyingParty rp) {
    Map<String, Object> options = new LinkedHashMap<>();
    options.put("challenge", challenges.forLogin());
    options.put("rpId", rp.id());
    options.put("timeout", CHALLENGE_LIFETIME.toMillis());
    options.put("userVerification", "required");
    return options;
  }

  /**
   * Checks the answer to {@link #loginOptions} and records the use of the passkey.
   *
   * @throws PasskeyRejectedException for every failure
   */
  User login(RelyingParty rp, JsonNode body) {
    byte[] clientDataBytes = bytes(body, "clientDataJSON", "client data");
    JsonNode clientData = clientData(clientDataBytes);
    if (!challenges.useForLogin(text(clientData, "challenge"))) {
      throw unknownChallenge();
    }
    checkClientData(clientData, "webauthn.get", rp);
    String id = base64(bytes(body, "id", "credential id"));
    User owner =
        store
            .findPasskeyOwner(id)
            .orElseThrow(() -> new PasskeyRejectedException("unknown passkey"));
    try {
      checkLogin(rp, body, clientDataBytes, owner, owner.passkey(id).orElseThrow());
    } catch (PasskeyRejectedException e) {
      throw e.forUser(owner.username());
    }
    return owner;
  }

  private void checkLogin(
      RelyingParty rp, JsonNode body, byte[] clientData, User owner, Passkey passkey) {
    if (body.hasNonNull("userHandle")
        && !Secrets.constantTimeEquals(owner.userHandle(), text(body, "userHandle"))) {
      throw new PasskeyRejectedException("user handle of another user");
    }
    if (!rp.id().equals(passkey.rpId())) {
      throw new PasskeyRejectedException("passkey of another host name");
    }
    byte[] signed = bytes(body, "authenticatorData", "authenticator data");
    AuthenticatorData data = AuthenticatorData.parse(signed);
    data.check(passkey.rpId());
    PasskeyKey key =
        PasskeyKey.parse(decode(passkey.publicKey(), "public key"), passkey.algorithm());
    if (!key.verifies(bytes(body, "signature", "signature"), signed, Secrets.sha256(clientData))) {
      throw new PasskeyRejectedException("signature is wrong");
    }
    if (!store.recordPasskeyUse(owner.username(), passkey.id(), data.signCount())) {
      throw new PasskeyRejectedException("sign counter did not grow, passkey may be copied");
    }
  }

  // ---------------------------------------------------------------- registration

  /** The options for {@code navigator.credentials.create()}. */
  Map<String, Object> registrationOptions(String username, RelyingParty rp) {
    User user = store.user(username).orElseThrow(() -> AuthException.notFound("User not found"));
    AuthStore.requireRoomForPasskey(user);
    String userHandle = user.userHandle() == null ? Secrets.randomToken() : user.userHandle();
    Map<String, Object> options = new LinkedHashMap<>();
    options.put("challenge", challenges.forRegistration(username, userHandle));
    options.put("rp", ordered("id", rp.id(), "name", RP_NAME));
    Map<String, Object> userEntity = ordered("id", userHandle, "name", username);
    userEntity.put("displayName", username);
    options.put("user", userEntity);
    options.put(
        "pubKeyCredParams",
        List.of(
            ordered("type", "public-key", "alg", PasskeyKey.ES256),
            ordered("type", "public-key", "alg", PasskeyKey.RS256)));
    options.put(
        "excludeCredentials",
        user.passkeys().stream()
            .map(passkey -> ordered("type", "public-key", "id", passkey.id()))
            .collect(Collectors.toList()));
    Map<String, Object> selection = ordered("residentKey", "required", "requireResidentKey", true);
    selection.put("userVerification", "required");
    options.put("authenticatorSelection", selection);
    options.put("attestation", "none");
    options.put("timeout", CHALLENGE_LIFETIME.toMillis());
    return options;
  }

  /**
   * Checks the answer to {@link #registrationOptions} and stores the new passkey.
   *
   * @throws PasskeyRejectedException if the answer is wrong
   */
  Passkey.PasskeyView register(String username, RelyingParty rp, JsonNode body) {
    JsonNode clientData = clientData(bytes(body, "clientDataJSON", "client data"));
    String userHandle =
        challenges
            .useForRegistration(text(clientData, "challenge"), username)
            .orElseThrow(PasskeyService::unknownChallenge);
    checkClientData(clientData, "webauthn.create", rp);
    String name = name(body);
    AuthenticatorData data =
        AuthenticatorData.parse(bytes(body, "authenticatorData", "authenticator data"));
    data.check(rp.id());
    String id = base64(data.credentialId());
    JsonNode algorithm = body.path("publicKeyAlgorithm");
    if (!algorithm.isIntegralNumber() || !algorithm.canConvertToInt()) {
      throw new PasskeyRejectedException("algorithm missing");
    }
    byte[] publicKey = bytes(body, "publicKey", "public key");
    PasskeyKey.parse(publicKey, algorithm.intValue());
    Passkey passkey =
        new Passkey(
            id,
            name,
            base64(publicKey),
            algorithm.intValue(),
            rp.id(),
            data.signCount(),
            clock.instant().toString(),
            null);
    store.addPasskey(username, userHandle, passkey);
    return passkey.view();
  }

  private static String name(JsonNode body) {
    String name = text(body, "name");
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isEmpty() || trimmed.length() > MAX_NAME_LENGTH) {
      throw AuthException.badRequest(
          "Passkey name must have 1 to " + MAX_NAME_LENGTH + " characters");
    }
    return trimmed;
  }

  // ---------------------------------------------------------------- helpers

  /** What the browser signed besides the authenticator data. */
  private static JsonNode clientData(byte[] bytes) {
    try {
      JsonNode node = Json.node(new String(bytes, UTF_8));
      if (node != null && node.isObject()) {
        return node;
      }
    } catch (RuntimeException e) {
      // malformed JSON, same answer as for any other value
    }
    throw new PasskeyRejectedException("client data can't be read");
  }

  private static void checkClientData(JsonNode clientData, String type, RelyingParty rp) {
    if (!type.equals(text(clientData, "type"))) {
      throw new PasskeyRejectedException("wrong type of client data");
    }
    JsonNode crossOrigin = clientData.get("crossOrigin");
    if (crossOrigin != null && !(crossOrigin.isBoolean() && !crossOrigin.booleanValue())) {
      throw new PasskeyRejectedException("used in a cross-origin frame");
    }
    if (!rp.acceptsOrigin(text(clientData, "origin"))) {
      throw new PasskeyRejectedException("origin of the page does not match the host name");
    }
  }

  private static PasskeyRejectedException unknownChallenge() {
    return new PasskeyRejectedException("challenge unknown, used or expired");
  }

  private static byte[] bytes(JsonNode body, String field, String description) {
    return decode(text(body, field), description);
  }

  private static byte[] decode(String base64, String description) {
    if (base64 == null || base64.isEmpty()) {
      throw new PasskeyRejectedException(description + " missing");
    }
    try {
      return Base64.getUrlDecoder().decode(base64);
    } catch (IllegalArgumentException e) {
      throw new PasskeyRejectedException(description + " can't be read");
    }
  }

  private static String base64(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  private static Map<String, Object> ordered(String k1, Object v1, String k2, Object v2) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put(k1, v1);
    map.put(k2, v2);
    return map;
  }
}
