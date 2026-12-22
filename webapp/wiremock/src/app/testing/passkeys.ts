/** Fakes for the WebAuthn answers of a browser. */

export const bufferOf = (...bytes: number[]): ArrayBuffer => new Uint8Array(bytes).buffer;

export const bytesOf = (source: BufferSource): number[] => Array.from(new Uint8Array(source as ArrayBuffer));

/** Lets the promises of the browser calls finish. */
export const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

const credential = (response: object): PublicKeyCredential =>
  ({ id: "cred-1", type: "public-key", response }) as unknown as PublicKeyCredential;

export const fakeAssertion = (): PublicKeyCredential =>
  credential({
    clientDataJSON: bufferOf(1),
    authenticatorData: bufferOf(2, 3),
    signature: bufferOf(0xfb, 0xff, 0xbf),
    userHandle: bufferOf(4, 5, 6),
  });

export const fakeAttestation = (overrides: object = {}): PublicKeyCredential =>
  credential({
    clientDataJSON: bufferOf(1),
    getAuthenticatorData: () => bufferOf(2, 3),
    getPublicKey: () => bufferOf(7, 8, 9),
    getPublicKeyAlgorithm: () => -7,
    ...overrides,
  });

/** auth/passkeys/options answer of the server */
export const passkeyOptions = () => ({
  challenge: "-_8",
  rp: { id: "localhost", name: "WireMock" },
  user: { id: "AQ", name: "alice", displayName: "alice" },
  pubKeyCredParams: [
    { type: "public-key", alg: -7 },
    { type: "public-key", alg: -257 },
  ],
  excludeCredentials: [{ type: "public-key", id: "AgM" }],
  authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
  attestation: "none",
  timeout: 300000,
});
