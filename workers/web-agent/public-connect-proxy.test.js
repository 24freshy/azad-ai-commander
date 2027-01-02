"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { isPublicIPv4, parseConnectRequest, resolvePublicIPv4 } = require("./public-connect-proxy");

test("allows a public IPv4 address", () => {
  assert.equal(isPublicIPv4("1.1.1.1"), true);
});
test("blocks private, loopback, link-local and metadata ranges", () => {
  for (const ip of ["10.0.0.1","127.0.0.1","169.254.169.254","172.16.0.1","192.168.1.1","100.64.0.1"]) {
    assert.equal(isPublicIPv4(ip), false, ip);
  }
});
test("blocks documentation, benchmarking and multicast/reserved ranges", () => {
  for (const ip of ["192.0.2.1","198.18.0.1","198.51.100.1","203.0.113.1","224.0.0.1","240.0.0.1"]) {
    assert.equal(isPublicIPv4(ip), false, ip);
  }
});
test("rejects IPv6 and non-IP values in the IPv4 public-address classifier", () => {
  assert.equal(isPublicIPv4("::1"), false);
  assert.equal(isPublicIPv4("not-an-ip"), false);
});
test("rejects literal private targets during DNS resolution", async () => {
  await assert.rejects(resolvePublicIPv4("127.0.0.1"), /private or restricted/);
});
test("waits for a complete CONNECT header before parsing fragmented TCP data", () => {
  assert.equal(parseConnectRequest(Buffer.from("CONNECT example.com:443 HTTP/1.1\\r\\nHost: example.com:443\\r\\n")), null);
  const parsed = parseConnectRequest(Buffer.from("CONNECT example.com:443 HTTP/1.1\\r\\nHost: example.com:443\\r\\n\\r\\n"));
  assert.equal(parsed.hostname, "example.com");
  assert.equal(parsed.port, 443);
  assert.equal(parsed.head.length, 0);
});
test("preserves bytes received after the CONNECT header for the tunnel", () => {
  const parsed = parseConnectRequest(Buffer.from("CONNECT example.com:443 HTTP/1.1\\r\\n\\r\\nTLS"));
  assert.equal(parsed.head.toString(), "TLS");
});
test("rejects malformed CONNECT requests and non-443 ports", () => {
  assert.equal(parseConnectRequest(Buffer.from("GET https://example.com/ HTTP/1.1\\r\\n\\r\\n")).error, true);
  assert.equal(parseConnectRequest(Buffer.from("CONNECT example.com:8080 HTTP/1.1\\r\\n\\r\\n")).error, true);
});
