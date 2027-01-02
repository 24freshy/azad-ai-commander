const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

test('only Initial Setup is active before setup status is resolved', () => {
  const activeViews = [...html.matchAll(/<section[^>]*class="view active"[^>]*id="(view-[^"]+)"|<section[^>]*id="(view-[^"]+)"[^>]*class="view active"/g)];
  assert.equal(activeViews.length, 1);
  assert.equal(activeViews[0][1] || activeViews[0][2], 'view-setup');
});

test('every navigation destination has a matching view section', () => {
  const destinations = [...html.matchAll(/data-view="([a-z-]+)"/g)].map(match => match[1]);
  const views = new Set([...html.matchAll(/id="view-([a-z-]+)"/g)].map(match => match[1]));
  assert.ok(destinations.length > 0);
  for (const destination of destinations) assert.ok(views.has(destination), 'Missing view for ' + destination);
});

test('router validates destinations and supports browser back/forward', () => {
  assert.ok(app.includes('function view(v,options={})'));
  assert.ok(app.includes("!target||!target.classList.contains('view')"));
  assert.ok(app.includes('history[method]'));
  assert.ok(app.includes("addEventListener('popstate'"));
  assert.ok(app.includes("addEventListener('hashchange'"));
});

test('New Chat uses the shared router', () => {
  assert.ok(app.includes("view('agent');closeSidebar()"));
  assert.ok(!app.includes("classList.toggle('active',x.id==='view-agent')"));
});
