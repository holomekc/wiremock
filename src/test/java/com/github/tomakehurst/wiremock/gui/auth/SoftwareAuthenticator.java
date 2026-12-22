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

import static java.nio.charset.StandardCharsets.UTF_8;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.github.tomakehurst.wiremock.common.Json;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

/**
 * A passkey in software plus the browser in front of it: answers challenges like {@code
 * navigator.credentials.create()/get()}. The fields can be changed to produce wrong answers.
 */
class SoftwareAuthenticator {

  static final int UP = 0x01;
  static final int UV = 0x04;
  static final int AT = 0x40;

  final int algorithm;
  final KeyPair keys;
  byte[] credentialId = random(32);
  String rpId = "localhost";
  String origin = "http://localhost:8080";
  int flags = UP | UV;
  long signCount;
  String type;
  Object crossOrigin = false;

  SoftwareAuthenticator(int algorithm, KeyPair keys) {
    this.algorithm = algorithm;
    this.keys = keys;
  }

  static SoftwareAuthenticator ec() {
    return new SoftwareAuthenticator(-7, ecKeys("secp256r1"));
  }

  static SoftwareAuthenticator rsa() {
    return new SoftwareAuthenticator(-257, rsaKeys(2048));
  }

  static KeyPair ecKeys(String curve) {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
      generator.initialize(new ECGenParameterSpec(curve));
      return generator.generateKeyPair();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  static KeyPair rsaKeys(int bits) {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(bits);
      return generator.generateKeyPair();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  SoftwareAuthenticator at(String rpId, String origin) {
    this.rpId = rpId;
    this.origin = origin;
    return this;
  }

  String id() {
    return base64(credentialId);
  }

  /** The body of {@code POST /auth/passkeys}. */
  ObjectNode register(String challenge, String name) {
    ObjectNode body = Json.getObjectMapper().createObjectNode();
    body.put("name", name);
    body.put("clientDataJSON", base64(clientData("webauthn.create", challenge)));
    body.put("authenticatorData", base64(attestedData()));
    body.put("publicKey", base64(keys.getPublic().getEncoded()));
    body.put("publicKeyAlgorithm", algorithm);
    return body;
  }

  /** The body of {@code POST /auth/login/passkey}. */
  ObjectNode login(String challenge, String userHandle) {
    byte[] clientData = clientData("webauthn.get", challenge);
    byte[] authenticatorData = authenticatorData(flags);
    ObjectNode body = Json.getObjectMapper().createObjectNode();
    body.put("id", id());
    body.put("clientDataJSON", base64(clientData));
    body.put("authenticatorData", base64(authenticatorData));
    body.put("signature", base64(sign(authenticatorData, clientData)));
    body.put("userHandle", userHandle);
    return body;
  }

  byte[] clientData(String defaultType, String challenge) {
    ObjectNode json = Json.getObjectMapper().createObjectNode();
    json.put("type", type == null ? defaultType : type);
    json.put("challenge", challenge);
    json.put("origin", origin);
    if (crossOrigin != null) {
      json.set("crossOrigin", Json.getObjectMapper().valueToTree(crossOrigin));
    }
    return json.toString().getBytes(UTF_8);
  }

  byte[] authenticatorData(int flags) {
    return ByteBuffer.allocate(37)
        .put(sha256(rpId.getBytes(UTF_8)))
        .put((byte) flags)
        .putInt((int) signCount)
        .array();
  }

  byte[] attestedData() {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    try {
      out.write(authenticatorData(flags | AT));
      out.write(new byte[16]);
      out.write(credentialId.length >> 8);
      out.write(credentialId.length);
      out.write(credentialId);
      out.write(0xa0); // the COSE key, which the server does not read
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
    return out.toByteArray();
  }

  byte[] sign(byte[] authenticatorData, byte[] clientData) {
    try {
      Signature signature =
          Signature.getInstance(
              keys.getPublic().getAlgorithm().equals("RSA") ? "SHA256withRSA" : "SHA256withECDSA");
      signature.initSign(keys.getPrivate());
      signature.update(authenticatorData);
      signature.update(sha256(clientData));
      return signature.sign();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  static byte[] sha256(byte[] bytes) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(bytes);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  static byte[] random(int length) {
    byte[] bytes = new byte[length];
    new SecureRandom().nextBytes(bytes);
    return bytes;
  }

  static String base64(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  static byte[] bytes(JsonNode body, String field) {
    return Base64.getUrlDecoder().decode(body.get(field).asText());
  }
}
