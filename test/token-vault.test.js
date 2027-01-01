const test = require("node:test");
const assert = require("node:assert/strict");
const { encryptPayload, decryptPayload, getEncryptionKey } = require("../lib/token-vault");

const key = "a".repeat(64);

test("AES-256-GCM vault encrypts and restores token payloads", () => {
  const payload = {
    googleTokens: { accessToken: "access-secret", refreshToken: "refresh-secret" },
    googleAccount: { channelId: "channel-123" },
    googleSessionId: "session-456"
  };
  const encrypted = encryptPayload(payload, key);
  assert.equal(JSON.stringify(encrypted).includes("access-secret"), false);
  assert.equal(JSON.stringify(encrypted).includes("refresh-secret"), false);
  assert.deepEqual(decryptPayload(encrypted, key), payload);
});

test("AES-256-GCM rejects tampered ciphertext and wrong keys", () => {
  const encrypted = encryptPayload({ token: "private" }, key);
  const tampered = { ...encrypted, ciphertext: Buffer.from("tampered").toString("base64") };
  assert.throws(() => decryptPayload(tampered, key));
  assert.throws(() => decryptPayload(encrypted, "b".repeat(64)));
});

test("vault encryption key must be exactly 32 bytes encoded as hex", () => {
  assert.equal(getEncryptionKey(key).length, 32);
  assert.throws(() => getEncryptionKey("too-short"));
});
