const test=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs");const source=fs.readFileSync(require.resolve("../server"),"utf8");
test("AI provider checks use current configured Gemini and Groq model identifiers",()=>{
 assert.match(source,/gemini-3\\.8-flash/);
 assert.match(source,/openai\\/gpt-oss-20b/);
 assert.doesNotMatch(source,/gemini-2\\.0-flash|llama-3\\.3-70b-versatile/);
});
test("Groq reasoning model receives enough completion tokens and suppresses reasoning-only output",()=>{
 assert.match(source,/max_completion_tokens:256,include_reasoning:false/);
 assert.match(source,/max_completion_tokens:1200,include_reasoning:false/);
 assert.doesNotMatch(source,/max_tokens:(20|700)/);
});

test("external project integrations expose secure setup requirements without claiming operational status",()=>{
 for(const key of ["TIMESFM_WORKER_URL","TIMESFM_WORKER_API_KEY","YOUTUBE_SKILL_RUNNER_URL","YOUTUBE_SKILL_RUNNER_TOKEN","OPEN_GENERATIVE_AI_BASE_URL","OPEN_GENERATIVE_AI_API_KEY","SELLBIRD_MCP_BRIDGE_URL","SELLBIRD_AGENT_TOKEN","MONEYPRINTERTURBO_BASE_URL","MONEYPRINTERTURBO_API_KEY"]) assert.match(source,new RegExp(key));
 assert.match(source,/not_installed/);
 assert.match(source,/missing_mcp_bridge/);
});

test("integration summary counts verified services as configured and keeps unverified credentials pending",()=>{
 assert.match(source,/status: verified \\? "verified" : configured \\? "credentials_present" : "needs_credentials", verified/);
 assert.match(source,/configured: statuses\\.filter\\(x => x\\.verified \\|\\| x\\.status === "credentials_present"\\)\\.length, pending: statuses\\.filter\\(x => !x\\.verified\\)\\.length/);
});
