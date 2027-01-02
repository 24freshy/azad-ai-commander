"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { decryptBackup } = require("./decrypt");
const { postgresEnvironment, verifyUploadedObject } = require("./run");

const key = Buffer.from("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", "hex");
const MAGIC = Buffer.from("AZADBK01");

function fixture(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, iv, encrypted, cipher.getAuthTag()]);
}

test("AES-256-GCM backup decrypts and authenticates before restore", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "azad-backup-test-"));
  const input = path.join(dir, "backup.aes");
  const output = path.join(dir, "recovered.dump");
  const plain = Buffer.from("postgres custom archive fixture\n");
  process.env.BACKUP_ENCRYPTION_KEY = key.toString("hex");
  try {
    fs.writeFileSync(input, fixture(plain), { mode: 0o600 });
    const result = await decryptBackup(input, output);
    assert.equal(result.authenticated, true);
    assert.deepEqual(fs.readFileSync(output), plain);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("tampered backup is rejected and partial plaintext is removed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "azad-backup-test-"));
  const input = path.join(dir, "tampered.aes");
  const output = path.join(dir, "must-not-remain.dump");
  process.env.BACKUP_ENCRYPTION_KEY = key.toString("hex");
  try {
    const encrypted = fixture(Buffer.from("sensitive database bytes"));
    encrypted[encrypted.length - 1] ^= 0xff;
    fs.writeFileSync(input, encrypted, { mode: 0o600 });
    await assert.rejects(decryptBackup(input, output), /authentication\/decryption failed/);
    assert.equal(fs.existsSync(output), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PostgreSQL URL credentials are passed through libpq environment, not process arguments", () => {
  const secret = "p%40ss%2Fword";
  const env = postgresEnvironment(
    "postgresql://backup_user:" + secret + "@db.internal:5432/commander_db?sslmode=require&application_name=azad-backup",
    { PATH: "/usr/bin", DATABASE_URL: "must-be-removed", PGPASSWORD: "old-value" }
  );
  assert.equal(env.PGHOST, "db.internal");
  assert.equal(env.PGPORT, "5432");
  assert.equal(env.PGDATABASE, "commander_db");
  assert.equal(env.PGUSER, "backup_user");
  assert.equal(env.PGPASSWORD, "p@ss/word");
  assert.equal(env.PGSSLMODE, "require");
  assert.equal(env.PGAPPNAME, "azad-backup");
  assert.equal(env.DATABASE_URL, undefined);
});

test("OCI backup verification requires exact remote size and SHA-256 metadata", () => {
  const expected = { size: 4096, sha256: "a".repeat(64) };
  assert.equal(verifyUploadedObject({
    statusCode: 200,
    headers: { "content-length": "4096", "x-amz-meta-sha256": expected.sha256 }
  }, expected), true);
  assert.throws(() => verifyUploadedObject({
    statusCode: 200,
    headers: { "content-length": "4095", "x-amz-meta-sha256": expected.sha256 }
  }, expected), /size, or SHA-256 metadata/);
  assert.throws(() => verifyUploadedObject({
    statusCode: 200,
    headers: { "content-length": "4096", "x-amz-meta-sha256": "b".repeat(64) }
  }, expected), /size, or SHA-256 metadata/);
  assert.throws(() => verifyUploadedObject({
    statusCode: 404,
    headers: { "content-length": "4096", "x-amz-meta-sha256": expected.sha256 }
  }, expected), /size, or SHA-256 metadata/);
});
