"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runTinyFishAgent, validateTargetUrl, parseSseEvent } = require("../lib/tinyfish-agent");

test("TinyFish target validation accepts public HTTPS URLs only", () => {
  assert.equal(validateTargetUrl("https://example.com/path"), "https://example.com/path");
  for (const value of ["http://example.com", "file:///etc/passwd", "https://localhost", "https://127.0.0.1", "https://service.local", "https://user:pass@example.com"]) {
    assert.throws(() => validateTargetUrl(value));
  }
});

test("TinyFish SSE parser extracts JSON data events", () => {
  assert.deepEqual(parseSseEvent('event: COMPLETE\ndata: {"type":"COMPLETE","run_id":"r1"}'), { type: "COMPLETE", run_id: "r1" });
  assert.equal(parseSseEvent("data: [DONE]"), null);
});

test("TinyFish agent returns only a provider COMPLETE result", async () => {
  const chunks = ['data: {"type":"STEP","run_id":"r1"}\n\n', 'data: {"type":"COMPLETE","run_id":"r1","status":"COMPLETED","result":{"ok":true}}\n\n'];
  const fetchImpl = async (url, options) => {
    assert.equal(url, "https://agent.tinyfish.ai/v1/automation/run-sse");
    assert.equal(options.headers["X-API-Key"], "sk-tinyfish-test");
    return { ok: true, status: 200, body: (async function*(){ for (const chunk of chunks) yield Buffer.from(chunk); })() };
  };
  const result = await runTinyFishAgent({ url: "https://example.com", goal: "Read the public homepage and summarize its title.", apiKey: "sk-tinyfish-test", fetchImpl });
  assert.equal(result.runId, "r1");
  assert.deepEqual(result.result, { ok: true });
});

test("TinyFish agent fails closed on missing completion and invalid inputs", async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, body: (async function*(){ yield Buffer.from('data: {"type":"STEP"}\n\n'); })() });
  await assert.rejects(() => runTinyFishAgent({ url: "https://example.com", goal: "valid research goal", apiKey: "sk-test", fetchImpl }), /without a COMPLETE event/);
  await assert.rejects(() => runTinyFishAgent({ url: "https://localhost", goal: "valid research goal", apiKey: "sk-test", fetchImpl }), /public HTTPS/);
  await assert.rejects(() => runTinyFishAgent({ url: "https://example.com", goal: "short", apiKey: "sk-test", fetchImpl }), /8 to 4,000/);
});
