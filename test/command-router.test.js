const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveCommanderTask } = require("../lib/command-router");

test("natural-language health commands route to the health agent task", () => {
  assert.equal(resolveCommanderTask("Run a full system health check").taskType, "system_health_audit");
  assert.equal(resolveCommanderTask("सिस्टम हेल्थ की जाँच करो").taskType, "system_health_audit");
});

test("integration audit commands route to the integration agent task", () => {
  assert.equal(resolveCommanderTask("Please audit all integrations").taskType, "integration_audit");
  assert.equal(resolveCommanderTask("सभी कनेक्शन की जाँच करो").taskType, "integration_audit");
});

test("unsupported requests are not silently converted into executable tasks", () => {
  assert.equal(resolveCommanderTask("Publish a video to YouTube"), null);
  assert.equal(resolveCommanderTask("Write and publish an SEO article"), null);
  assert.equal(resolveCommanderTask(""), null);
});
