// Before the app itself: "Try again" loads the page once more as it is, with an invitation or a place in its address. Without this file the link leads to the plain map.
// Safari keeps in mind that a script was cut off and does not ask for it again, however often the page is loaded: so all of them are asked for first.
document.querySelector('#boot a').addEventListener('click', (e) => {
  e.preventDefault(); const a = e.currentTarget; if (a.dataset.busy) return;
  a.dataset.busy = 1; a.textContent = '…';
  const files = [...document.querySelectorAll('link[rel=modulepreload], link[rel=stylesheet], script[src]')].map((x) => fetch(x.href || x.src, { cache: 'no-cache' }).then((r) => r.arrayBuffer()).catch(() => {}));
  Promise.race([Promise.all(files), new Promise((ok) => setTimeout(ok, 20000))]).then(() => location.reload());
});
