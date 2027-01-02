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

test("API keys are returned once, stored as hashes, authenticated and revocable", async () => {
  const {TokenVault}=require("../lib/token-vault");
  const crypto=require("node:crypto");
  const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;
  let stored,revoked=false;
  vault.pool={query:async(sql,params)=>{
    if(sql.includes("INSERT INTO commander_api_keys")){stored={key_id:params[0],owner_id:params[1],name:params[2],key_prefix:params[3],key_hash:params[4],role:params[5]};return {rows:[{key_id:params[0],owner_id:params[1],name:params[2],key_prefix:params[3],role:params[5]}]};}
    if(sql.startsWith("UPDATE commander_api_keys SET last_used_at"))return {rows:!revoked&&params[0]===stored.key_hash?[{key_id:stored.key_id,owner_id:stored.owner_id,role:stored.role}]:[]};
    if(sql.startsWith("UPDATE commander_api_keys SET revoked_at")){revoked=true;return {rowCount:params[1]==="owner@example.com"?1:0,rows:[]};}
    if(sql.startsWith("SELECT key_id,owner_id,name"))return {rows:[]};
    return {rows:[],rowCount:0};
  }};
  const created=await vault.createApiKey("owner@example.com","CI integration","operator");
  assert.match(created.api_key,/^azad_live_[A-Za-z0-9_-]{43}$/);
  assert.equal(stored.key_hash,crypto.createHash("sha256").update(created.api_key).digest("hex"));
  assert.equal(JSON.stringify(stored).includes(created.api_key),false);
  assert.equal((await vault.authenticateApiKey(created.api_key)).owner_id,"owner@example.com");
  assert.equal(await vault.authenticateApiKey("invalid"),null);
  assert.equal(await vault.revokeApiKey("owner@example.com",created.key_id),true);
  assert.equal(await vault.authenticateApiKey(created.api_key),null);
});
test("API key creation rejects invalid owner and role", async()=>{
 const {TokenVault}=require("../lib/token-vault");const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;vault.pool={query:async()=>({rows:[]})};
 await assert.rejects(()=>vault.createApiKey("invalid","x","operator"),/owner/);
 await assert.rejects(()=>vault.createApiKey("owner@example.com","x","admin"),/role/);
});


test("API key rotation atomically revokes the old key and returns a replacement once", async()=>{
 const {TokenVault}=require("../lib/token-vault");
 const vault=Object.create(TokenVault.prototype);
 vault.encryptionKey=key;
 const old={key_id:"11111111-1111-4111-8111-111111111111",name:"CI key",role:"operator"};
 const calls=[];
 const client={
  query:async(sql,params=[])=>{
   calls.push(sql);
   if(sql==="SELECT key_id,name,role FROM commander_api_keys WHERE key_id=$1 AND owner_id=$2 AND revoked_at IS NULL FOR UPDATE")return {rows:params[0]===old.key_id&&params[1]==="owner@example.com"?[old]:[]};
   if(sql.startsWith("INSERT INTO commander_api_keys"))return {rows:[{key_id:params[0],owner_id:params[1],name:params[2],key_prefix:params[3],role:params[5],created_at:new Date().toISOString()}]};
   return {rows:[],rowCount:1};
  },
  release:()=>{}
 };
 vault.pool={connect:async()=>client};
 const rotated=await vault.rotateApiKey("owner@example.com",old.key_id);
 assert.match(rotated.api_key,/^azad_live_[A-Za-z0-9_-]{43}$/);
 assert.equal(rotated.name,"CI key");
 assert.equal(rotated.role,"operator");
 assert.ok(calls.includes("BEGIN")&&calls.includes("COMMIT"));
 assert.ok(calls.some(sql=>sql.startsWith("UPDATE commander_api_keys SET revoked_at")));
 assert.equal(JSON.stringify(rotated).includes(rotated.api_key),true);
 await assert.rejects(()=>vault.rotateApiKey("other@example.com",old.key_id),/not found/);
});

test("API key rotation atomically revokes the old key and returns a replacement once",async()=>{
 const {TokenVault}=require("../lib/token-vault");const vault=Object.create(TokenVault.prototype);vault.encryptionKey=key;const calls=[];
 const client={query:async(sql,params)=>{calls.push(sql);if(sql.startsWith("SELECT name,role"))return {rowCount:1,rows:[{name:"Automation",role:"operator"}]};if(sql.startsWith("INSERT INTO commander_api_keys"))return {rows:[{key_id:params[0],name:params[2],role:params[5]}]};return {rowCount:1,rows:[]};},release:()=>calls.push("RELEASE")};
 vault.pool={connect:async()=>client};
 const id="123e4567-e89b-42d3-a456-426614174000";const result=await vault.rotateApiKey("owner@example.com",id);
 assert.match(result.api_key,/^azad_live_[A-Za-z0-9_-]{43}$/);assert.equal(result.rotated_from,id);
 assert.ok(calls.includes("COMMIT"));assert.ok(calls.some(x=>x.startsWith("UPDATE commander_api_keys SET revoked_at")));assert.equal(calls.at(-1),"RELEASE");
});
