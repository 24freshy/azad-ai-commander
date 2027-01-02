const test=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs");const source=fs.readFileSync(require.resolve("../server"),"utf8");
test("AI provider checks use current configured Gemini and Groq model identifiers",()=>{
 assert.match(source,/gemini-3\.8-flash/);
 assert.match(source,/openai\/gpt-oss-20b/);
 assert.doesNotMatch(source,/gemini-2\.0-flash|llama-3\.3-70b-versatile/);
});
test("Groq reasoning model receives enough completion tokens and suppresses reasoning-only output",()=>{
 assert.match(source,/max_completion_tokens:256,include_reasoning:false/);
 assert.match(source,/max_completion_tokens:1200,include_reasoning:false/);
 assert.doesNotMatch(source,/max_tokens:(20|700)/);
});
