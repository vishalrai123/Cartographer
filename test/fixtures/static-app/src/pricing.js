import { renderHeader } from './components/header.js';

renderHeader(document.getElementById('header'));
const dlg = document.getElementById('dlg');
document.getElementById('checkout').addEventListener('click', () => fetch('/api/checkout', { method: 'POST' }));
document.getElementById('save').addEventListener('click', () => dlg.showModal());
document.getElementById('close').addEventListener('click', () => dlg.close());
setInterval(() => fetch('/api/poll?_=' + Date.now()).catch(() => {}), 700);
