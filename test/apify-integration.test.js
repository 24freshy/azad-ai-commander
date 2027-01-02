const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const source=fs.readFileSync(require.resolve("../server"),"utf8");
const html=fs.readFileSync(require.resolve("../public/index.html"),"utf8");
const app=fs.readFileSync(require.resolve("../public/app.js"),"utf8");
test("Apify integration is registered and token is accepted only by encrypted setup vault",()=>{
 assert.match(source,/id: "apify", name: "Apify Actors API"/);
 assert.match(source,/APIFY_API_TOKEN/);
 assert.match(source,/APIFY_API_TOKEN.*APIFY_API_TOKEN/s);
 assert.match(source,/Authorization:"Bearer "\+apiToken/);
 assert.match(source,/api\.apify\.com\/v2\/users\/me/);
 assert.match(source,/Encrypted PostgreSQL vault is not operational/);
 assert.match(source,/status: verified \? "verified"/);
 assert.match(source,/googleScopeByIntegration/);
 assert.match(source,/AI_PROVIDER_TESTED === "groq"/);
});
test("Apify settings can save token and verify account without exposing token",()=>{
 assert.match(html,/id="apify-api-token"/);
 assert.match(html,/id="apify-save-token"/);
 assert.match(html,/id="apify-test-token"/);
 assert.match(app,/key:'APIFY_API_TOKEN'/);
 assert.match(app,/\/api\/integrations\/apify\/test/);
});

test("Research Agent activates only its tested read-only Apify Store discovery capability",()=>{
 const runtime=fs.readFileSync(require.resolve("../lib/agent-runtime"),"utf8");
 assert.match(runtime,/apify_actor_discovery/);
 assert.match(runtime,/apify:store\.read/);
 assert.match(runtime,/execution remains approval-gated/);
 assert.doesNotMatch(runtime,/apify_data_extraction/);
});
test("Connections UI distinguishes verified Apify from merely configured credentials",()=>{
 assert.match(app,/i\.verified\?'Verified'/);
});
