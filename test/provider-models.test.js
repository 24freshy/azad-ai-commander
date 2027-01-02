const test=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs");const source=fs.readFileSync(require.resolve("../server"),"utf8");
test("AI provider checks use current configured Gemini and Groq model identifiers",()=>{
 assert.match(source,/gemini-3\.8-flash/);
 assert.match(source,/openai\/gpt-oss-20b/);
 assert.doesNotMatch(source,/gemini-2\.0-flash|llama-3\.3-70b-versatile/);
});
