"use strict";
const dns = require("node:dns").promises;
const net = require("node:net");

function ipv4Number(ip) {
  if (net.isIP(ip) !== 4) return null;
  return ip.split(".").reduce((n, part) => (n * 256) + Number(part), 0) >>> 0;
}
function inRange(n, start, end) { return n >= start && n <= end; }
function isPublicIPv4(ip) {
  const n = ipv4Number(ip);
  if (n === null) return false;
  const blocked = [
    ["0.0.0.0", "0.255.255.255"], ["10.0.0.0", "10.255.255.255"],
    ["100.64.0.0", "100.127.255.255"], ["127.0.0.0", "127.255.255.255"],
    ["169.254.0.0", "169.254.255.255"], ["172.16.0.0", "172.31.255.255"],
    ["192.0.0.0", "192.0.0.255"], ["192.0.2.0", "192.0.2.255"],
    ["192.88.99.0", "192.88.99.255"], ["192.168.0.0", "192.168.255.255"],
    ["198.18.0.0", "198.19.255.255"], ["198.51.100.0", "198.51.100.255"],
    ["203.0.113.0", "203.0.113.255"], ["224.0.0.0", "255.255.255.255"]
  ];
  return !blocked.some(([a,b]) => inRange(n, ipv4Number(a), ipv4Number(b)));
}
async function resolvePublicIPv4(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host || host.includes(":") || host.includes("/") || host.includes("@")) throw new Error("Invalid target host.");
  if (net.isIP(host) === 6) throw new Error("IPv6 targets are not enabled.");
  const records = net.isIP(host) === 4 ? [{address:host}] : await dns.lookup(host, {all:true, verbatim:true, family:4});
  if (!records.length || records.some(r => !isPublicIPv4(r.address))) throw new Error("Target resolves to a private or restricted IPv4 address.");
  return records[0].address;
}
function createPinnedConnectProxy() {
  const server = net.createServer(socket => {
    socket.once("data", async first => {
      const line = first.toString("latin1").split("\r\n", 1)[0];
      const match = /^CONNECT ([^ ]+) HTTP\/1\.[01]$/i.exec(line);
      if (!match) { socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
      const authority = match[1];
      const split = authority.lastIndexOf(":");
      const hostname = authority.slice(0, split).replace(/^\[|\]$/g, "");
      const port = Number(authority.slice(split + 1));
      if (split < 1 || port !== 443 || hostname.includes(":")) {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return;
      }
      let upstream;
      try {
        const address = await resolvePublicIPv4(hostname);
        upstream = net.connect({host:address, port:443});
        upstream.setTimeout(15000, () => upstream.destroy(new Error("Upstream connection timed out.")));
        upstream.once("connect", () => {
          socket.write("HTTP/1.1 200 Connection Established\r\nProxy-Agent: AZAD-Web-Agent\r\n\r\n");
          upstream.pipe(socket);
          socket.pipe(upstream);
        });
        upstream.once("error", () => {
          if (!socket.destroyed) socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
        });
        socket.once("close", () => upstream.destroy());
      } catch {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      }
    });
  });
  server.on("connection", socket => socket.setTimeout(20000, () => socket.destroy()));
  return {
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          server.removeListener("error", reject);
          resolve(server.address().port);
        });
      });
    },
    close() {
      return new Promise(resolve => server.close(() => resolve()));
    }
  };
}
module.exports = { createPinnedConnectProxy, isPublicIPv4, resolvePublicIPv4 };
