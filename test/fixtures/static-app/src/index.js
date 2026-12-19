import { renderHeader } from './components/header.js';

renderHeader(document.getElementById('header'));
let rows = [];
let desc = true;

function render() {
  const tbody = document.getElementById('rows');
  tbody.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.symbol}</td><td>${r.pnl}</td>`;
    return tr;
  }));
  document.getElementById('total').textContent = String(rows.reduce((a, r) => a + r.pnl, 0));
}

async function load(url = '/api/holdings') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`api ${res.status}`);
  rows = await res.json();
  render();
}

function sortRows() {
  desc = !desc;
  rows = [...rows].sort((a, b) => (desc ? b.pnl - a.pnl : a.pnl - b.pnl));
  render();
}

for (const tab of document.querySelectorAll('[role=tab]')) {
  tab.addEventListener('click', () => {
    for (const t of document.querySelectorAll('[role=tab]')) {
      t.setAttribute('aria-selected', String(t === tab));
      document.getElementById(t.dataset.panel).hidden = t !== tab;
    }
  });
}
document.getElementById('refresh')?.addEventListener('click', () => load('/api/holdings'));
document.getElementById('sort')?.addEventListener('click', sortRows);
document.getElementById('delete')?.addEventListener('click', () => fetch('/api/delete', { method: 'POST' }));
document.getElementById('dismiss')?.addEventListener('click', () => {
  localStorage.setItem('dismissed', '1');
  document.getElementById('banner').hidden = true;
});
if (localStorage.getItem('dismissed')) document.getElementById('banner').hidden = true;
setInterval(() => fetch('/api/poll?_=' + Date.now()).catch(() => {}), 300);
load();
