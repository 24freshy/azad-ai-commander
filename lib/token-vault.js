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
    await this.pool.query("CREATE TABLE IF NOT EXISTS commander_browser_sessions (session_id UUID PRIMARY KEY, owner_id TEXT NOT NULL, label TEXT NOT NULL, record_version SMALLINT NOT NULL, iv TEXT NOT NULL, auth_tag TEXT NOT NULL, ciphertext TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    await this.pool.query("CREATE INDEX IF NOT EXISTS commander_browser_sessions_owner_expiry_idx ON commander_browser_sessions(owner_id, expires_at)");
    await this.pool.query("CREATE TABLE IF NOT EXISTS commander_api_keys (key_id UUID PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK (role IN ('read','operator')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_used_at TIMESTAMPTZ, expires_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ)");
    await this.pool.query("CREATE INDEX IF NOT EXISTS commander_api_keys_owner_idx ON commander_api_keys(owner_id,created_at DESC)");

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

  async createBrowserSession(ownerId, label, state, ttlHours = 24) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner) || owner.length > 320) throw new Error('A valid session owner is required.');
    const cleanLabel = String(label || 'Browser session').trim().slice(0, 80);
    if (!cleanLabel) throw new Error('Browser session label is required.');
    const ttl = Number(ttlHours);
    if (!Number.isInteger(ttl) || ttl < 1 || ttl > 720) throw new Error('Browser session TTL must be between 1 and 720 hours.');
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Browser session state must be a JSON object.');
    const safeState = JSON.parse(JSON.stringify(state));
    if (Buffer.byteLength(JSON.stringify(safeState), 'utf8') > 1024 * 1024) throw new Error('Browser session state exceeds the 1 MB limit.');
    const sessionId = crypto.randomUUID();
    const encrypted = encryptPayload({sessionId, ownerId:owner, state:safeState}, this.encryptionKey);
    const result = await this.pool.query("INSERT INTO commander_browser_sessions (session_id,owner_id,label,record_version,iv,auth_tag,ciphertext,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW()+($8 * INTERVAL '1 hour')) RETURNING session_id,owner_id,label,expires_at,created_at,updated_at", [sessionId,owner,cleanLabel,encrypted.version,encrypted.iv,encrypted.authTag,encrypted.ciphertext,ttl]);
    return result.rows[0];
  }
  async listBrowserSessions(ownerId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid session owner is required.');
    await this.pool.query('DELETE FROM commander_browser_sessions WHERE expires_at<=NOW()');
    const result = await this.pool.query('SELECT session_id,owner_id,label,expires_at,created_at,updated_at FROM commander_browser_sessions WHERE owner_id=$1 AND expires_at>NOW() ORDER BY created_at DESC LIMIT 100', [owner]);
    return result.rows;
  }
  async getBrowserSession(ownerId, sessionId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid session owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(sessionId || ''))) throw new Error('Valid browser session ID is required.');
    const result = await this.pool.query('SELECT session_id,owner_id,label,record_version,iv,auth_tag,ciphertext,expires_at,created_at,updated_at FROM commander_browser_sessions WHERE session_id=$1 AND owner_id=$2 AND expires_at>NOW()', [sessionId,owner]);
    if (!result.rows.length) return null;
    const row = result.rows[0];
    const payload = decryptPayload({version:Number(row.record_version),iv:row.iv,authTag:row.auth_tag,ciphertext:row.ciphertext}, this.encryptionKey);
    if (payload.sessionId !== row.session_id || payload.ownerId !== owner) throw new Error('Browser session integrity check failed.');
    return {session_id:row.session_id,owner_id:row.owner_id,label:row.label,state:payload.state,expires_at:row.expires_at,created_at:row.created_at,updated_at:row.updated_at};
  }
  async updateBrowserSession(ownerId, sessionId, state) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid session owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(sessionId || ''))) throw new Error('Valid browser session ID is required.');
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Browser session state must be a JSON object.');
    const safeState = JSON.parse(JSON.stringify(state));
    if (Buffer.byteLength(JSON.stringify(safeState), 'utf8') > 1024 * 1024) throw new Error('Browser session state exceeds the 1 MB limit.');
    const encrypted = encryptPayload({sessionId, ownerId:owner, state:safeState}, this.encryptionKey);
    const result = await this.pool.query('UPDATE commander_browser_sessions SET record_version=$3,iv=$4,auth_tag=$5,ciphertext=$6,updated_at=NOW() WHERE session_id=$1 AND owner_id=$2 AND expires_at>NOW() RETURNING session_id,owner_id,label,expires_at,created_at,updated_at', [sessionId,owner,encrypted.version,encrypted.iv,encrypted.authTag,encrypted.ciphertext]);
    return result.rows[0] || null;
  }
  async deleteBrowserSession(ownerId, sessionId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid session owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(sessionId || ''))) throw new Error('Valid browser session ID is required.');
    const result = await this.pool.query('DELETE FROM commander_browser_sessions WHERE session_id=$1 AND owner_id=$2 RETURNING session_id', [sessionId,owner]);
    return result.rowCount > 0;
  }
  async createApiKey(ownerId, name, role = 'operator') {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner) || owner.length > 320) throw new Error('A valid API key owner is required.');
    const cleanName = String(name || '').trim().slice(0, 80);
    if (!cleanName) throw new Error('API key name is required.');
    if (!['read','operator'].includes(role)) throw new Error('API key role must be read or operator.');
    await this.pool.query('CREATE TABLE IF NOT EXISTS commander_api_keys (key_id UUID PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK (role IN (\'read\',\'operator\')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_used_at TIMESTAMPTZ, expires_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ)');
    await this.pool.query('CREATE INDEX IF NOT EXISTS commander_api_keys_owner_idx ON commander_api_keys(owner_id,created_at DESC)');
    const raw = 'azad_live_' + crypto.randomBytes(32).toString('base64url');
    const keyId = crypto.randomUUID();
    const keyHash = crypto.createHash('sha256').update(raw).digest('hex');
    const prefix = raw.slice(0, 18);
    const result = await this.pool.query('INSERT INTO commander_api_keys (key_id,owner_id,name,key_prefix,key_hash,role) VALUES ($1,$2,$3,$4,$5,$6) RETURNING key_id,owner_id,name,key_prefix,role,created_at', [keyId,owner,cleanName,prefix,keyHash,role]);
    return {...result.rows[0],api_key:raw};
  }
  async listApiKeys(ownerId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid API key owner is required.');
    const result = await this.pool.query('SELECT key_id,owner_id,name,key_prefix,role,created_at,last_used_at,expires_at,revoked_at FROM commander_api_keys WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100', [owner]);
    return result.rows;
  }
  async authenticateApiKey(rawKey) {
    const key = String(rawKey || '').trim();
    if (!/^azad_live_[A-Za-z0-9_-]{43}$/.test(key)) return null;
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    const result = await this.pool.query('UPDATE commander_api_keys SET last_used_at=NOW() WHERE key_hash=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>NOW()) RETURNING key_id,owner_id,role', [hash]);
    return result.rows[0] || null;
  }
  async rotateApiKey(ownerId, keyId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid API key owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(keyId || ''))) throw new Error('Valid API key ID is required.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const previous = await client.query('SELECT name,role FROM commander_api_keys WHERE key_id=$1 AND owner_id=$2 AND revoked_at IS NULL FOR UPDATE', [keyId,owner]);
      if (!previous.rowCount) throw new Error('API key not found or already revoked.');
      const raw = 'azad_live_' + crypto.randomBytes(32).toString('base64url');
      const nextId = crypto.randomUUID();
      const hash = crypto.createHash('sha256').update(raw).digest('hex');
      const prefix = raw.slice(0, 18);
      const created = await client.query('INSERT INTO commander_api_keys (key_id,owner_id,name,key_prefix,key_hash,role) VALUES ($1,$2,$3,$4,$5,$6) RETURNING key_id,owner_id,name,key_prefix,role,created_at', [nextId,owner,previous.rows[0].name,prefix,hash,previous.rows[0].role]);
      await client.query('UPDATE commander_api_keys SET revoked_at=NOW() WHERE key_id=$1 AND owner_id=$2', [keyId,owner]);
      await client.query('COMMIT');
      return {...created.rows[0],api_key:raw,rotated_from:keyId};
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally { client.release(); }
  }
  async revokeApiKey(ownerId, keyId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)) throw new Error('A valid API key owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(keyId || ''))) throw new Error('Valid API key ID is required.');
    const result = await this.pool.query('UPDATE commander_api_keys SET revoked_at=NOW() WHERE key_id=$1 AND owner_id=$2 AND revoked_at IS NULL RETURNING key_id', [keyId,owner]);
    return result.rowCount > 0;
  }

  async rotateApiKey(ownerId, keyId) {
    const owner = String(ownerId || '').trim().toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(owner) || owner.length > 320) throw new Error('A valid API key owner is required.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(keyId || ''))) throw new Error('Valid API key ID is required.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const selected = await client.query('SELECT key_id,name,role FROM commander_api_keys WHERE key_id=$1 AND owner_id=$2 AND revoked_at IS NULL FOR UPDATE', [keyId, owner]);
      if (!selected.rows.length) throw new Error('API key not found or already revoked.');
      const old = selected.rows[0];
      const raw = 'azad_live_' + crypto.randomBytes(32).toString('base64url');
      const nextId = crypto.randomUUID();
      const hash = crypto.createHash('sha256').update(raw).digest('hex');
      const prefix = raw.slice(0, 18);
      await client.query('UPDATE commander_api_keys SET revoked_at=NOW() WHERE key_id=$1 AND owner_id=$2 AND revoked_at IS NULL', [keyId, owner]);
      const inserted = await client.query('INSERT INTO commander_api_keys (key_id,owner_id,name,key_prefix,key_hash,role) VALUES ($1,$2,$3,$4,$5,$6) RETURNING key_id,owner_id,name,key_prefix,role,created_at', [nextId,owner,old.name,prefix,hash,old.role]);
      await client.query('COMMIT');
      return {...inserted.rows[0],api_key:raw};
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async clear() {
    await this.pool.query("DELETE FROM commander_oauth_vault WHERE vault_key = $1", ["google-primary"]);
  }

  async close() {
    await this.pool.end();
  }
}

module.exports = { TokenVault, encryptPayload, decryptPayload, getEncryptionKey };
