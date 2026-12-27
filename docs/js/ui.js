// Small DOM helpers and icons. Map data is only ever inserted as text, never as HTML.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  return el;
}
const P = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  back: '<path d="M15 4 7 12l8 8"/>',
  plus: '<path d="M12 4v16M4 12h16"/>', minus: '<path d="M4 12h16"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  route: '<path d="M6 20V10a4 4 0 0 1 4-4h9"/><path d="m15 2 4.5 4L15 10"/>',
  loop: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18.5 2v5h-5M5.5 22v-5h5"/>',
  lift: '<path d="M2 7 22 3M12 5v5"/><rect x="6" y="10" width="12" height="10" rx="2.5"/><path d="M6 15h12"/>',
  liftdown: '<path d="M4 4v13M4 17l-2.5-3M4 17l2.5-3M9 6l13-3M15 5v5"/><rect x="10" y="10" width="11" height="9" rx="2"/>',
  phone: '<path d="M5 3h4l2 5-2.5 2a12 12 0 0 0 5.500 5.500l2-2.500 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" fill="currentColor" stroke="none"/>',
  walk: '<circle cx="13" cy="4" r="1.800" fill="currentColor"/><path d="m9 21 3-6-3-3 1.500-5 3.500 2.500 3 1M12 15l3 6M10.500 7 7 9.500V13"/>',
  flag: '<path d="M5 22V3h13l-3 4.500L18 12H5"/>',
  warn: '<path d="M12 3 22 20H2z"/><path d="M12 9v5M12 17v.5"/>',
  swap: '<path d="M7 4v16M7 20l-4-4M7 20l4-4M17 20V4M17 4l-4 4M17 4l4 4"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  down: '<path d="M12 3v12M7 10.500l5 5 5-5M4 20h16"/>', ok: '<path d="m4 12.500 5.500 5.500L20 6.500"/>', next: '<path d="m9 4 8 8-8 8"/>', home: '<path d="M3 12 12 4l9 8M6 10v10h12V10"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.200v.3"/>',
};
export function svg(name, size = 28) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;
  return t.content.firstChild;
}
export const dist = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`);
export const mb = (n) => `${Math.max(1, Math.round(n / 1e6))} MB`;
