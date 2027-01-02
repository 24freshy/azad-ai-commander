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
function parseConnectRequest(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || "");
  const end = data.indexOf("\r\n\r\n");
  if (end < 0) return null;
  const header = data.subarray(0, end).toString("latin1");
  const line = header.split("\r\n", 1)[0];
  const match = /^CONNECT ([^ ]+) HTTP\/1\.[01]$/i.exec(line);
  if (!match) return { error: true };
  const authority = match[1];
  const split = authority.lastIndexOf(":");
  if (split < 1) return { error: true };
  const hostname = authority.slice(0, split).replace(/^\[|\]$/g, "");
  const port = Number(authority.slice(split + 1));
  if (!hostname || hostname.includes(":") || /[\s/?#@]/.test(hostname) || port !== 443) return { error: true };
  return { hostname, port, head: data.subarray(end + 4) };
}
function createPinnedConnectProxy() {
  const server = net.createServer(socket => {
    let buffered = Buffer.alloc(0);
    let handling = false;
    const reject = (status = "403 Forbidden") => {
      if (!socket.destroyed) socket.end("HTTP/1.1 " + status + "\r\nConnection: close\r\n\r\n");
    };
    const onData = chunk => {
      if (handling) return;
      buffered = Buffer.concat([buffered, chunk]);
      if (buffered.length > 16384) { handling = true; socket.removeListener("data", onData); reject("431 Request Header Fields Too Large"); return; }
      const request = parseConnectRequest(buffered);
      if (!request) return;
      handling = true;
      socket.removeListener("data", onData);
      if (request.error) { reject(); return; }
      (async () => {
        let upstream;
        try {
          const address = await resolvePublicIPv4(request.hostname);
          if (socket.destroyed) return;
          upstream = net.connect({host:address, port:443});
          upstream.setTimeout(15000, () => upstream.destroy(new Error("Upstream connection timed out.")));
          upstream.once("connect", () => {
            if (socket.destroyed) { upstream.destroy(); return; }
            // Timeouts protect connection establishment only; do not kill idle,
            // otherwise healthy HTTPS keep-alive tunnels after they are connected.
            upstream.setTimeout(0);
            socket.setTimeout(0);
            socket.write("HTTP/1.1 200 Connection Established\r\nProxy-Agent: AZAD-Web-Agent\r\n\r\n");
            if (request.head.length) upstream.write(request.head);
            upstream.pipe(socket);
            socket.pipe(upstream);
          });
          upstream.once("error", () => {
            if (!socket.destroyed) reject("502 Bad Gateway");
          });
          socket.once("close", () => upstream.destroy());
        } catch {
          reject();
          if (upstream) upstream.destroy();
        }
      })();
    };
    socket.on("data", onData);
    socket.setTimeout(20000, () => socket.destroy());
  });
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
module.exports = { createPinnedConnectProxy, isPublicIPv4, parseConnectRequest, resolvePublicIPv4 };
