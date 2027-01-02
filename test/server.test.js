const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../server");

test("health endpoint returns a healthy service response", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(base + "/health");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, "azad-ai-commander");
});

test("status endpoint exposes modules and integration readiness without secrets", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(base + "/api/status");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.ok(Array.isArray(body.modules) && body.modules.length >= 1);
  assert.ok(body.modules.some((item) => item.id === "video" && item.status === "missing_worker_connection"));
  assert.ok(body.modules.every((item) => item.status !== "ready_for_connection"));
  assert.ok(Array.isArray(body.integrations) && body.integrations.length >= 1);
  assert.equal(body.summary.total, body.integrations.length);
  assert.equal(body.summary.configured + body.summary.pending, body.summary.total);
  assert.equal(typeof body.vault.ready, "boolean");
  assert.equal(typeof body.vault.databaseConfigured, "boolean");
  for (const integration of body.integrations) {
    assert.ok(["credentials_present", "needs_credentials"].includes(integration.status));
    assert.equal("secret" in integration, false);
    assert.ok(Array.isArray(integration.missing));
    assert.ok(Array.isArray(integration.required));
    assert.ok(integration.required.length >= integration.missing.length);
  }
});

test("configuration requirements lists variable names, never values", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/config/requirements`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.integrations.some((item) => item.required.includes("GEMINI_API_KEY")));
  assert.equal(JSON.stringify(body).includes("sk-"), false);
});

test("Google account status never exposes personal account metadata", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/account/google`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(typeof body.configured, "boolean");
  assert.equal(body.connected, false);
  assert.equal(body.account, undefined);
  assert.equal(body.storage, "memory_only_until_persistent_token_vault_is_operational");
});

test("Google disconnect rejects requests without a same-origin Origin header", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/account/google/disconnect`, { method: "POST" });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.ok, false);
});

test("private analytics endpoints reject unauthenticated visitors", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const youtube = await fetch(base + "/api/analytics/youtube");
  assert.equal(youtube.status, 401);
  const sites = await fetch(base + "/api/analytics/search-console/sites");
  assert.equal(sites.status, 401);
  const query = await fetch(base + "/api/analytics/search-console/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ siteUrl: "https://example.com/" })
  });
  assert.equal(query.status, 401);
});

test("Google OAuth routes fail safely when credentials are absent", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/google`, { redirect: "manual" });
  assert.equal(response.status, 503);
});


test("token vault readiness is explicit and never exposes secret values", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await (await fetch(base + "/health")).json();
  assert.equal(health.vault.ready, false);
  assert.equal(health.vault.databaseConfigured, false);
  assert.equal(health.vault.encryptionKeyConfigured, false);
  const status = await (await fetch(base + "/api/status")).json();
  const vault = status.integrations.find((item) => item.id === "secure_vault");
  assert.ok(vault);
  assert.deepEqual(vault.missing.sort(), ["DATABASE_URL", "TOKEN_ENCRYPTION_KEY"]);
  assert.equal(JSON.stringify(health).includes("postgres://"), false);
});


test("Agent status reports provider readiness without exposing credentials", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/agent/status`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.providers.gemini.configured, false);
  assert.equal(body.providers.groq.configured, false);
  assert.equal(body.providers.groq.role, "primary");
  assert.ok(body.capabilities.includes("gemini_groq_failover"));
  assert.equal(JSON.stringify(body).includes("API_KEY"), false);
});

test("Agent connection verification requires same-origin requests and reports blocked setup accurately", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const denied = await fetch(base + "/api/agent/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ command: "verify_connections" })
  });
  assert.equal(denied.status, 403);
  const response = await fetch(base + "/api/agent/command", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://127.0.0.1:" + server.address().port },
    body: JSON.stringify({ command: "verify_connections" })
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.result.allConnectionsVerified, false);
  assert.ok(body.result.setup.some((item) => item.id === "secure_vault" && item.operational === false));
  assert.equal(JSON.stringify(body).includes("TOKEN_ENCRYPTION_KEY="), false);
});


test("AI setup endpoints reject cross-origin requests and fail closed without encrypted storage", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, body] of [
    ["/api/setup/secret", { key: "GEMINI_API_KEY", value: "not-a-real-key" }],
    ["/api/setup/test-ai", { provider: "auto" }]
  ]) {
    const denied = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    assert.equal(denied.status, 403, path + " must reject missing Origin");
    const blocked = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": "https://127.0.0.1:" + server.address().port },
      body: JSON.stringify(body)
    });
    assert.equal(blocked.status, 503, path + " must fail closed without an operational vault");
  }
});

test("AI setup client automatically tests after saving and preserves actionable failures", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../public/app.js"), "utf8");
  assert.match(source, /await setupTestAI\(\)/);
  assert.match(source, /AI connection test असफल/);
});

test("Oracle Object Storage verification requires same-origin and authenticated Commander session", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const crossOrigin = await fetch(base + "/api/integrations/oracle-object-storage/test", { method: "POST" });
  assert.equal(crossOrigin.status, 403);
  const unauthenticated = await fetch(base + "/api/integrations/oracle-object-storage/test", {
    method: "POST",
    headers: { Origin: "https://127.0.0.1:" + server.address().port, "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(unauthenticated.status, 401);
  const body = await unauthenticated.json();
  assert.equal(body.ok, false);
  assert.equal(JSON.stringify(body).includes("OCI_OBJECT_STORAGE_SECRET_KEY"), false);
});

test("Oracle Object Storage setup form and connection verification are wired without exposing credentials", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../public/app.js"), "utf8");
  assert.match(source, /oracle-connection-form/);
  assert.match(source, /OCI_OBJECT_STORAGE_SECRET_KEY/);
  assert.match(source, /api\/integrations\/oracle-object-storage\/test/);
  assert.match(source, /Save securely &amp; Test Oracle Connection/);
});

test("YouTube Skill runner verification requires a same-origin authenticated Commander session", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const blockedOrigin = await fetch(base + "/api/integrations/youtube-skill/test", { method: "POST" });
  assert.equal(blockedOrigin.status, 403);
  const unauthenticated = await fetch(base + "/api/integrations/youtube-skill/test", {
    method: "POST",
    headers: { Origin: "https://127.0.0.1:" + server.address().port, "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(unauthenticated.status, 401);
  const body = await unauthenticated.json();
  assert.equal(body.ok, false);
  assert.equal(JSON.stringify(body).includes("YOUTUBE_SKILL_RUNNER_TOKEN"), false);
});

test("YouTube Skill module remains unavailable until the pinned runner is verified", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/modules`);
  assert.equal(response.status, 200);
  const body = await response.json();
  const module = body.modules.find(item => item.id === "youtube_skill_runner");
  assert.ok(module);
  assert.equal(module.status, "not_installed");
});

test("YouTube Skill execution proxy requires same-origin authenticated access", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const payload = { tool: "hookscore", input: { hook: "A useful opening hook" } };
  const blockedOrigin = await fetch(base + "/api/integrations/youtube-skill/run", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
  assert.equal(blockedOrigin.status, 403);
  const unauthenticated = await fetch(base + "/api/integrations/youtube-skill/run", {
    method: "POST",
    headers: { Origin: "https://127.0.0.1:" + server.address().port, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  assert.equal(unauthenticated.status, 401);
});

test("Gmail inbox endpoint requires authenticated Google session", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/gmail/messages`);
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(JSON.stringify(body).includes("gmail.readonly"), false);
});

test("Gmail integration is listed without exposing account or token data", async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/status`);
  const body = await response.json();
  const gmail = body.integrations.find(item => item.id === "gmail");
  assert.ok(gmail);
  assert.equal(gmail.name, "Gmail (Read-only Inbox)");
  assert.ok(gmail.required.includes("GOOGLE_CLIENT_ID"));
  assert.equal("accessToken" in gmail, false);
});

test("private Commander analytics and task events require an authenticated Google session",async(t)=>{
 const server=app.listen(0);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 for(const path of ["/api/commander/analytics?hours=24","/api/commander/tasks/example-task/events"]){
  const response=await fetch(base+path);
  assert.equal(response.status,401,path);
  const body=await response.json();
  assert.equal(body.authenticated,false,path);
 }
});

test("browser session endpoints require an authenticated Google session", async (t) => {
  const server=app.listen(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  const list=await fetch(base+"/api/commander/sessions");
  assert.equal(list.status,401);
  const create=await fetch(base+"/api/commander/sessions",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://commander.example.com"},body:JSON.stringify({label:"test",state:{cookies:[]}})});
  assert.equal(create.status,401);
  const read=await fetch(base+"/api/commander/sessions/123e4567-e89b-42d3-a456-426614174000");
  assert.equal(read.status,401);
  const remove=await fetch(base+"/api/commander/sessions/123e4567-e89b-42d3-a456-426614174000",{method:"DELETE",headers:{Origin:"https://commander.example.com"}});
  assert.equal(remove.status,401);
});

test("versioned API endpoints reject requests without an API key",async(t)=>{
 const server=app.listen(0);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 for(const path of ["/v1/health","/v1/agents","/v1/tasks","/v1/usage","/v1/sessions","/v1/workers","/v1/analytics","/v1/schedules"]){
  const response=await fetch(base+path);
  assert.equal(response.status,401,path);
  const body=await response.json();assert.equal(body.ok,false,path);
 }
});

test("browser and schedule management endpoints require Google authentication",async(t)=>{
 const server=app.listen(0);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 for(const [path,options] of [
  ["/api/commander/schedules",{}],
  ["/api/commander/schedules",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://commander.example.com"},body:JSON.stringify({taskType:"system_health_audit",payload:{},runAt:new Date(Date.now()+120000).toISOString()})}],
  ["/api/commander/schedules/123e4567-e89b-42d3-a456-426614174000",{method:"DELETE",headers:{Origin:"https://commander.example.com"}}]
 ]){
  const response=await fetch(base+path,options);assert.equal(response.status,401,path);
 }
});

test("Commander re-verifies a previously configured browser worker after restart before activating its agent", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../server"), "utf8");
  const startup = source.slice(source.indexOf("async function initializeAgentRuntime"));
  assert.ok(startup.includes("runtimeSecrets.AZAD_WEB_AGENT_WORKER_TESTED"));
  assert.ok(startup.includes('health.service!=="azad-ai-web-agent-worker"'));
  assert.ok(startup.includes('Authorization:"Bearer "+workerToken'));
  assert.ok(startup.includes('pathname="/v1/run"'));
  assert.ok(startup.includes("await runtime.setWebAgentOperational(true)"));
  assert.ok(startup.includes("await runtime.setWebAgentOperational(false)"));
  assert.ok(startup.indexOf("setWebAgentOperational(true)") < startup.indexOf("runtime.start()"));
});
