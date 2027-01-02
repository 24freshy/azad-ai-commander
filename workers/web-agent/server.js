"use strict";
const express = require("express");
const dns = require("node:dns").promises;
const net = require("node:net");
const crypto = require("node:crypto");
const { chromium } = require("playwright");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
const PORT = Number(process.env.PORT || 8090);
const TOKEN = process.env.WEB_AGENT_WORKER_TOKEN || "";
const MAX_TIMEOUT = 60000;

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  return p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255) ||
    p[0] === 10 || p[0] === 127 || p[0] === 0 || p[0] >= 224 ||
    (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}
function isPrivateIPv6(ip) {
  const x = ip.toLowerCase().split("%")[0];
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") ||
    /^fe[89ab]/.test(x) || x.startsWith("::ffff:") || x.startsWith("2001:db8:");
}
async function validatePublicHttps(value) {
  let u;
  try { u = new URL(String(value || "")); } catch { throw new Error("A valid public HTTPS URL is required."); }
  if (u.protocol !== "https:" || u.username || u.password || !u.hostname ||
      u.hostname === "localhost" || u.hostname.endsWith(".localhost") ||
      u.hostname.endsWith(".local") || u.hostname.endsWith(".internal")) {
    throw new Error("Only public HTTPS URLs are allowed.");
  }
  const literal = net.isIP(u.hostname);
  if (literal && (literal === 4 ? isPrivateIPv4(u.hostname) : isPrivateIPv6(u.hostname))) throw new Error("Private IP targets are blocked.");
  const records = literal ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true, verbatim: true });
  if (!records.length || records.some(r => net.isIP(r.address) === 4 ? isPrivateIPv4(r.address) : isPrivateIPv6(r.address))) {
    throw new Error("Target resolves to a private or restricted network address.");
  }
  return u.toString();
}
function authenticate(req,res,next) {
  if (!TOKEN || !req.get("authorization") || !safeEqual(req.get("authorization").replace(/^Bearer\s+/i,""),TOKEN)) return res.status(401).json({ok:false,error:"Worker authentication failed."});
  next();
}
function safeEqual(a,b) {
  const x=Buffer.from(String(a||"")), y=Buffer.from(String(b||""));
  return x.length===y.length && crypto.timingSafeEqual(x,y);
}
app.get("/health", (_req,res)=>res.json({ok:true,service:"azad-ai-web-agent-worker",browser:"playwright-chromium",authenticationConfigured:Boolean(TOKEN)}));
app.post("/v1/run", authenticate, async (req,res) => {
  const goal=String(req.body?.goal||"").trim();
  if (goal.length<5 || goal.length>3000) return res.status(400).json({ok:false,error:"Goal must contain 5–3000 characters."});
  let target;
  try { target=await validatePublicHttps(req.body?.url); } catch(e) { return res.status(400).json({ok:false,error:e.message}); }
  const timeout=Math.max(5000,Math.min(MAX_TIMEOUT,Number(req.body?.timeoutMs)||30000));
  const started=Date.now();
  let browser;
  try {
    browser=await chromium.launch({headless:true,args:["--disable-dev-shm-usage"]});
    const context=await browser.newContext({serviceWorkers:"block"});
    const page=await context.newPage();
    page.setDefaultTimeout(Math.min(timeout,15000));
    await page.route("**/*", async route => {
      try {
        const u=route.request().url();
        if (u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("about:")) return route.continue();
        await validatePublicHttps(u);
        return route.continue();
      } catch { return route.abort("blockedbyclient"); }
    });
    await page.goto(target,{waitUntil:"domcontentloaded",timeout});
    const title=await page.title();
    const finalUrl=page.url();
    await validatePublicHttps(finalUrl);
    const text=(await page.locator("body").innerText({timeout:10000}).catch(()=> "" )).slice(0,20000);
    const headings=await page.locator("h1,h2,h3").allTextContents().catch(()=>[]);
    const links=await page.locator("a[href]").evaluateAll(as=>as.slice(0,100).map(a=>({text:(a.innerText||"").trim().slice(0,200),href:a.href})));
    let screenshot=req.body?.includeScreenshot===true?await page.screenshot({type:"png",fullPage:false}).catch(()=>null):null;
    if(screenshot&&screenshot.length>1500000)screenshot=null;
    return res.json({ok:true,taskId:crypto.randomUUID(),status:"completed",result:{url:finalUrl,title,goal,headings:headings.slice(0,100),links,text,...(screenshot?{screenshotBase64:screenshot.toString("base64")}: {})},durationMs:Date.now()-started,completedAt:new Date().toISOString()});
  } catch(e) {
    return res.status(502).json({ok:false,status:"failed",error:String(e.message||e).slice(0,500),durationMs:Date.now()-started});
  } finally { if(browser) await browser.close().catch(()=>{}); }
});
app.listen(PORT,"0.0.0.0",()=>console.log("AZAD AI Web Agent worker listening on "+PORT));
