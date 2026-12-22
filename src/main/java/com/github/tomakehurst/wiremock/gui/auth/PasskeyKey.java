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

import java.math.BigInteger;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.EllipticCurve;
import java.security.spec.X509EncodedKeySpec;

/** The public key of a passkey: ECDSA on P-256 or RSA, both with SHA-256. */
final class PasskeyKey {

  /** COSE algorithm: ECDSA with P-256 and SHA-256. */
  static final int ES256 = -7;

  /** COSE algorithm: RSASSA-PKCS1-v1_5 with SHA-256. */
  static final int RS256 = -257;

  private static final int MIN_RSA_BITS = 2048;

  /** Larger keys only cost time at every login. */
  private static final int MAX_RSA_BITS = 8192;

  private final PublicKey key;
  private final String signatureAlgorithm;

  private PasskeyKey(PublicKey key, String signatureAlgorithm) {
    this.key = key;
    this.signatureAlgorithm = signatureAlgorithm;
  }

  /**
   * @param encoded X.509 SubjectPublicKeyInfo
   * @param algorithm COSE algorithm
   */
  static PasskeyKey parse(byte[] encoded, int algorithm) {
    try {
      X509EncodedKeySpec spec = new X509EncodedKeySpec(encoded);
      if (algorithm == ES256) {
        ECPublicKey key = (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(spec);
        if (!isOnP256(key)) {
          throw new PasskeyRejectedException("public key is not a P-256 key");
        }
        return new PasskeyKey(key, "SHA256withECDSA");
      }
      if (algorithm == RS256) {
        RSAPublicKey key = (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(spec);
        int bits = key.getModulus().bitLength();
        if (bits < MIN_RSA_BITS || bits > MAX_RSA_BITS) {
          throw new PasskeyRejectedException("RSA key size not supported");
        }
        return new PasskeyKey(key, "SHA256withRSA");
      }
    } catch (GeneralSecurityException e) {
      throw new PasskeyRejectedException("public key can't be read");
    }
    throw new PasskeyRejectedException("algorithm not supported");
  }

  boolean verifies(byte[] signature, byte[] authenticatorData, byte[] clientDataHash) {
    try {
      Signature verifier = Signature.getInstance(signatureAlgorithm);
      verifier.initVerify(key);
      verifier.update(authenticatorData);
      verifier.update(clientDataHash);
      return verifier.verify(signature);
    } catch (GeneralSecurityException e) {
      return false;
    }
  }

  private static boolean isOnP256(ECPublicKey key) throws GeneralSecurityException {
    AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
    parameters.init(new ECGenParameterSpec("secp256r1"));
    ECParameterSpec p256 = parameters.getParameterSpec(ECParameterSpec.class);
    ECParameterSpec actual = key.getParams();
    ECPoint point = key.getW();
    if (!actual.getCurve().equals(p256.getCurve())
        || !actual.getGenerator().equals(p256.getGenerator())
        || !actual.getOrder().equals(p256.getOrder())
        || point.equals(ECPoint.POINT_INFINITY)) {
      return false;
    }
    EllipticCurve curve = p256.getCurve();
    BigInteger p = ((ECFieldFp) curve.getField()).getP();
    BigInteger x = point.getAffineX();
    BigInteger right = x.pow(2).add(curve.getA()).multiply(x).add(curve.getB()).mod(p);
    return point.getAffineY().pow(2).mod(p).equals(right);
  }
}
