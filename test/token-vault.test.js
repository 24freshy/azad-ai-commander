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

test("browser session payload is encrypted at rest and owner-scoped", async () => {
  const { TokenVault } = require("../lib/token-vault");
  const vault = Object.create(TokenVault.prototype); vault.encryptionKey = key;
  let stored;
  vault.pool = { query: async (sql, params) => {
    if (sql.includes("INSERT INTO commander_browser_sessions")) {
      stored = {session_id:params[0],owner_id:params[1],label:params[2],record_version:params[3],iv:params[4],auth_tag:params[5],ciphertext:params[6],expires_at:"2030-01-01T00:00:00Z"};
      return {rows:[{session_id:params[0],owner_id:params[1],label:params[2],expires_at:stored.expires_at}]};
    }
    if (sql.includes("SELECT session_id,owner_id,label,record_version")) return {rows:params[1]==="owner@example.com"?[stored]:[]};
    throw new Error("Unexpected SQL");
  }};
  const created=await vault.createBrowserSession("owner@example.com","Research",{cookies:[{name:"sid",value:"secret-cookie"}]},12);
  assert.equal(JSON.stringify(stored).includes("secret-cookie"),false);
  assert.equal((await vault.getBrowserSession("owner@example.com",created.session_id)).state.cookies[0].value,"secret-cookie");
  assert.equal(await vault.getBrowserSession("other@example.com",created.session_id),null);
});
test("browser sessions reject invalid owners, TTLs, IDs and oversized state", async () => {
  const { TokenVault }=require("../lib/token-vault");
  const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;vault.pool={query:async()=>({rows:[],rowCount:0})};
  await assert.rejects(()=>vault.createBrowserSession("bad","x",{},24),/owner/);
  await assert.rejects(()=>vault.createBrowserSession("owner@example.com","x",{},0),/TTL/);
  await assert.rejects(()=>vault.createBrowserSession("owner@example.com","x","invalid",24),/JSON object/);
  await assert.rejects(()=>vault.createBrowserSession("owner@example.com","x",{large:"x".repeat(1024*1024)},24),/1 MB/);
  await assert.rejects(()=>vault.getBrowserSession("owner@example.com","bad"),/session ID/);
});
test("browser session deletion is scoped to the owner", async () => {
  const { TokenVault }=require("../lib/token-vault");
  const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;let args;
  vault.pool={query:async(_sql,params)=>{args=params;return {rowCount:params[1]==="owner@example.com"?1:0};}};
  const id="123e4567-e89b-42d3-a456-426614174000";
  assert.equal(await vault.deleteBrowserSession("other@example.com",id),false);
  assert.deepEqual(args,[id,"other@example.com"]);
  assert.equal(await vault.deleteBrowserSession("owner@example.com",id),true);
});

test("browser session updates re-encrypt state and preserve owner isolation", async () => {
  const {TokenVault}=require("../lib/token-vault");
  const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;
  let paramsSeen;
  vault.pool={query:async(_sql,params)=>{paramsSeen=params;return {rows:params[1]==="owner@example.com"?[{session_id:params[0],owner_id:params[1],label:"Research"}]:[]};}};
  const id="123e4567-e89b-42d3-a456-426614174000";
  const updated=await vault.updateBrowserSession("owner@example.com",id,{cookies:[{name:"sid",value:"rotated-cookie"}]});
  assert.equal(updated.session_id,id);
  assert.equal(paramsSeen[1],"owner@example.com");
  const decrypted=require("../lib/token-vault").decryptPayload({version:paramsSeen[2],iv:paramsSeen[3],authTag:paramsSeen[4],ciphertext:paramsSeen[5]},key);
  assert.equal(decrypted.state.cookies[0].value,"rotated-cookie");
  assert.equal(await vault.updateBrowserSession("other@example.com",id,{cookies:[]}),null);
});
