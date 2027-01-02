const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

test('only the setup screen is active before setup status is resolved', () => {
  const activeViews = [...html.matchAll(/<section\\b[^>]*class="[^"]*\\bview\\b[^"]*\\bactive\\b[^"]*"[^>]*id="(view-[^"]+)"|<section\\b[^>]*id="(view-[^"]+)"[^>]*class="[^"]*\\bview\\b[^"]*\\bactive\\b[^"]*"/g)];
  assert.equal(activeViews.length, 1);
  assert.match(activeViews[0][0], /id="view-setup"/);
});

test('every navigation destination has a matching view section', () => {
  const destinations = [...html.matchAll(/data-view="([a-z-]+)"/g)].map(match => match[1]);
  const views = new Set([...html.matchAll(/id="view-([a-z-]+)"/g)].map(match => match[1]));
  assert.ok(destinations.length > 0);
  for (const destination of destinations) assert.ok(views.has(destination), 'Missing view for '+destination);
});

test('router validates destinations and supports browser back/forward', () => {
  assert.match(app, /function view\\(v,options=\\{\\}\\)/);
  assert.match(app, /!target\\.classList\\.contains\\('view'\\)/);
  assert.match(app, /history\\[method\\]/);
  assert.match(app, /addEventListener\\('popstate'/);
  assert.match(app, /addEventListener\\('hashchange'/);
});

test('New Chat uses the same single-view router', () => {
  assert.match(app, /view\\('agent'\\);closeSidebar\\(\\)/);
  assert.doesNotMatch(app, /classList\\.toggle\\('active',x\\.id==='view-agent'\\)/);
});
