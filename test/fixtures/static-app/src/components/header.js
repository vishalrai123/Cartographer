export function renderHeader(el) {
  el.innerHTML = '<header><nav><a href="/">Home</a><a href="/pricing">Pricing</a></nav></header>';
  addEventListener('pagehide', () => {
    navigator.sendBeacon('/api/beacon', 'x');
    fetch('/api/ka', { method: 'POST', keepalive: true });
  });
}
