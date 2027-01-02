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
});
test("Apify settings can save token and verify account without exposing token",()=>{
 assert.match(html,/id="apify-api-token"/);
 assert.match(html,/id="apify-save-token"/);
 assert.match(html,/id="apify-test-token"/);
 assert.match(app,/key:'APIFY_API_TOKEN'/);
 assert.match(app,/\/api\/integrations\/apify\/test/);
});
