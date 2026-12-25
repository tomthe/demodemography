// Terms in the running text. A term is a link to the picture dictionary at the end of the page; this opens its entry on the spot instead.

let pop, from;

function close(focus) { if (!pop) return; pop.remove(); pop = null; from.removeAttribute('aria-expanded'); if (focus) from.focus({ preventScroll: true }); }

function open(a) {
  const entry = document.getElementById(a.hash.slice(1)); if (!entry) return false; const again = pop && from === a; close(); if (again) return true;
  const home = entry.querySelector('dt a'); pop = document.createElement('div'); pop.className = 'light word-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', entry.querySelector('dt').textContent); pop.tabIndex = -1;
  pop.append(entry.querySelector('.glyph').cloneNode(true), Object.assign(document.createElement('b'), { textContent: entry.querySelector('dt').textContent }), Object.assign(document.createElement('p'), { innerHTML: entry.querySelector('dd').innerHTML }));
  if (home) pop.append(Object.assign(document.createElement('a'), { href: home.hash, textContent: 'Go to its chapter' }));
  from = a; a.setAttribute('aria-expanded', 'true'); document.body.append(pop);
  const r = a.getClientRects()[0], w = pop.offsetWidth, h = pop.offsetHeight, up = r.bottom + h + 24 > innerHeight && r.top - h - 24 > 0;
  pop.style.left = Math.max(12, Math.min(innerWidth - w - 34, r.left - 20)) + 'px'; pop.style.top = scrollY + (up ? r.top - h - 10 : r.bottom + 10) + 'px'; pop.focus({ preventScroll: true }); return true;
}

export function words() {
  addEventListener('click', e => {
    const a = e.target.closest?.('a.term'); if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { if (open(a)) e.preventDefault(); return; }
    if (pop && (!pop.contains(e.target) || e.target.closest('a'))) close();
  });
  addEventListener('keydown', e => {
    if (!pop) return; if (e.key === 'Escape') { e.stopPropagation(); close(true); }
    if (pop && e.key === 'Tab' && pop.contains(document.activeElement)) { const a = [...pop.querySelectorAll('a')]; if (!a[a.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1)]) { e.preventDefault(); close(true); } } // the card is the last thing in the document: whoever tabs out of it goes on reading at the word
  }, true);
}
