const crypto = require("node:crypto");

function getEncryptionKey(value = process.env.TOKEN_ENCRYPTION_KEY) {
  if (!/^[a-f0-9]{64}$/i.test(String(value || ""))) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 bytes).");
  }
  return Buffer.from(value, "hex");
}

function encryptPayload(payload, keyValue) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(keyValue), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return {
    version: 1,
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}

function decryptPayload(record, keyValue) {
  if (!record || record.version !== 1) throw new Error("Unsupported encrypted vault record version.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(keyValue), Buffer.from(record.iv, "base64"));
  decipher.setAuthTag(Buffer.from(record.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(record.ciphertext, "base64")),
    decipher.final()
  ]);
  return JSON.parse(plaintext.toString("utf8"));
}

class TokenVault {
  constructor({ connectionString = process.env.DATABASE_URL, encryptionKey = process.env.TOKEN_ENCRYPTION_KEY } = {}) {
    if (!connectionString) throw new Error("DATABASE_URL is not configured.");
    getEncryptionKey(encryptionKey);
    const { Pool } = require("pg");
    this.encryptionKey = encryptionKey;
    this.pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ...(process.env.DATABASE_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {})
    });
  }

  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS commander_oauth_vault (
        vault_key TEXT PRIMARY KEY,
        record_version SMALLINT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    return this.load();
  }

  async save(payload) {
    const encrypted = encryptPayload(payload, this.encryptionKey);
    await this.pool.query(
      `INSERT INTO commander_oauth_vault (vault_key, record_version, iv, auth_tag, ciphertext, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (vault_key) DO UPDATE SET
         record_version = EXCLUDED.record_version,
         iv = EXCLUDED.iv,
         auth_tag = EXCLUDED.auth_tag,
         ciphertext = EXCLUDED.ciphertext,
         updated_at = NOW()`,
      ["google-primary", encrypted.version, encrypted.iv, encrypted.authTag, encrypted.ciphertext]
    );
  }

  async load() {
    const result = await this.pool.query(
      "SELECT record_version, iv, auth_tag, ciphertext FROM commander_oauth_vault WHERE vault_key = $1",
      ["google-primary"]
    );
    if (!result.rows.length) return null;
    const row = result.rows[0];
    return decryptPayload({
      version: Number(row.record_version),
      iv: row.iv,
      authTag: row.auth_tag,
      ciphertext: row.ciphertext
    }, this.encryptionKey);
  }

  async saveSecret(name, value) {
    const encrypted = encryptPayload({ value: String(value) }, this.encryptionKey);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS commander_secret_vault (secret_key TEXT PRIMARY KEY, record_version SMALLINT NOT NULL, iv TEXT NOT NULL, auth_tag TEXT NOT NULL, ciphertext TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await this.pool.query(`INSERT INTO commander_secret_vault (secret_key, record_version, iv, auth_tag, ciphertext, updated_at) VALUES ($1,$2,$3,$4,$5,NOW()) ON CONFLICT (secret_key) DO UPDATE SET record_version=EXCLUDED.record_version, iv=EXCLUDED.iv, auth_tag=EXCLUDED.auth_tag, ciphertext=EXCLUDED.ciphertext, updated_at=NOW()`, [name, encrypted.version, encrypted.iv, encrypted.authTag, encrypted.ciphertext]);
  }

  async loadSecrets() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS commander_secret_vault (secret_key TEXT PRIMARY KEY, record_version SMALLINT NOT NULL, iv TEXT NOT NULL, auth_tag TEXT NOT NULL, ciphertext TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const result = await this.pool.query("SELECT secret_key, record_version, iv, auth_tag, ciphertext FROM commander_secret_vault");
    return Object.fromEntries(result.rows.map(row => [row.secret_key, decryptPayload({ version:Number(row.record_version), iv:row.iv, authTag:row.auth_tag, ciphertext:row.ciphertext }, this.encryptionKey).value]));
  }

  async clear() {
    await this.pool.query("DELETE FROM commander_oauth_vault WHERE vault_key = $1", ["google-primary"]);
  }

  async close() {
    await this.pool.end();
  }
}

module.exports = { TokenVault, encryptPayload, decryptPayload, getEncryptionKey };
