// (0.11.25) Settings, Microscope: the Pi microscope's address and key (kept on this phone only, src/microscope.js), and
// a test that asks the Pi what it has. A link the Pi prints (index.html#scope=address&k=key) fills them in at once.
import { scopeSaved, scopeSave, scopeFromHash, scopeTest } from './microscope.js';
const $ = (id) => document.getElementById(id);
function show() { const s = scopeSaved(); $('scopeUrl').value = s ? s.url : ''; $('scopeKey').value = s ? s.key : ''; $('scopeState').textContent = s ? 'Saved: ' + s.url.replace(/^https?:\/\//, '') : 'Not set up'; }
async function test() { const s = scopeSave($('scopeUrl').value, $('scopeKey').value); show(); if (!s.url) return; $('scopeState').textContent = 'Asking the microscope...';
  try { const i = await scopeTest(s.url, s.key); $('scopeState').textContent = 'Reached: ' + i.name + (i.fake ? ' (made-up)' : '') + ', ' + i.cams.length + ' camera' + (i.cams.length === 1 ? '' : 's')
      + ['focus', 'x', 'y', 'light'].filter((k) => i[k]).map((k) => ({ focus: ', focus', x: ', X', y: ', Y', light: ', light' })[k]).join(''); }
  catch (e) { const m = (e && e.message) || String(e); $('scopeState').textContent = /key/.test(m) ? m : 'Not reached: is the Pi on, the helper running, and Tailscale on in this phone? (' + m + ')'; } }
if ($('scopeUrl')) { const fromLink = scopeFromHash(); show(); $('scopeGo').addEventListener('click', test); $('scopeForget').addEventListener('click', () => { scopeSave('', ''); show(); }); if (fromLink) test(); }
