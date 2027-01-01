const express = require("express");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 8080;
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));
const modules = [
  { id: "youtube", name: "YouTube Studio", status: "scaffolded", description: "Channel workflow and video production controls" },
  { id: "seo", name: "SEO Command", status: "scaffolded", description: "Search visibility and content operations" },
  { id: "social", name: "Social Command", status: "scaffolded", description: "Cross-platform publishing workflow" },
  { id: "analytics", name: "Analytics", status: "scaffolded", description: "Unified performance reporting" }
];
app.get("/health", (_req, res) => res.json({ ok: true, service: "azad-ai-commander", timestamp: new Date().toISOString() }));
app.get("/api/status", (_req, res) => res.json({ ok: true, modules, integrations: { youtube: "not_configured", google: "not_configured", meta: "not_configured" } }));
app.get("/api/modules", (_req, res) => res.json({ modules }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`AZAD AI COMMANDER listening on ${PORT}`));
