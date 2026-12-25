// Six invented headlines with real numbers, six questions from the page. The right question strikes the headline out and sets a better one.
// Text only. The list in the HTML is what readers without scripts see. Each number is computed or checked in the chapter it links to.
import { clock } from '../kit/scene.js';
import { h } from '../kit/ui.js';

const ASK = { // question: what it is good for
  whom: ['An average of whom?', 'is for one number that stands for many different people'],
  left: ['And how many left?', 'is for arrivals without departures'],
  ages: ['How old are they?', 'is for crowds that are compared with each other'],
  ruler: ['Old by which ruler?', 'is for the word “old”'],
  later: ['Fewer or later?', 'is for births counted year by year'],
  expect: ['Expected by whom?', 'is for comparisons with what should have happened'],
};

const SIX = [
  { old: 'Germans die more than twice as often as Egyptians', fact: 'In 2023 twelve of every 1,000 people died in Germany, five in Egypt.', ask: 'ages', hint: 'This headline compares two countries. How do they differ?',
    better: 'At every age, the risk of dying is higher in Egypt', why: 'In Germany 23 of 100 people are 65 or older, in Egypt five. Give both countries the ages of the world, and the death rates turn round: five per 1,000 in Germany, eleven in Egypt.', ch: 'standard',
    almost: { whom: 'Nearly. A death rate for everybody is an average over all ages. So ask about those ages.' } },
  { old: 'In the 18th century life was over at 36', fact: 'Sweden, 1751 to 1800: life expectancy was 36 years.', ask: 'whom', hint: 'This headline lets one number speak for a whole crowd. Who was in it?',
    better: 'In 18th-century Sweden one child in three died before the age of five', why: 'Those children pull the average down. Six in 100 people died in their thirties, and those who reached 20 had almost 39 more years to live, on average.', ch: 'lifetable',
    almost: { ages: 'Nearly. Ask it about the people inside this number.', ruler: 'Fair, but at 36 nobody was old in Sweden either.' } },
  { old: 'Birth rate at record low', fact: 'Sweden, 1999: 1.5 children per woman.', ask: 'later', hint: 'This headline adds up the births of a single year.',
    better: 'Swedish women have their children later', why: 'Women born in 1970 were 29 in 1999, in the middle of their childbearing years. They ended up with two children each, on average. Ask it every time, because the answer can also be “fewer”: in South Korea it mostly is.', ch: 'tempo',
    almost: { whom: 'Nearly. It is an average of all women in one year. What if many of them only waited?', left: 'Nobody leaves in this headline. Some simply have not arrived yet.' } },
  { old: '1.48 million arrive in a single year', fact: 'Germany, 2025.', ask: 'left', hint: 'This headline watches only one of two doors.',
    better: '235,000 more people come than go', why: '1.24 million people moved out in the same year. And because more people died than were born, Germany ended the year with 110,000 people fewer.', ch: 'flows',
    almost: { ages: 'A good question, for later. Most people who move are young. First, something is missing from the count.' } },
  { old: 'The share of old people has doubled since 1950', fact: 'The world: five of 100 people were 65 or older in 1950, ten in 2023.', ask: 'ruler', hint: 'This headline has drawn a line through the ages.',
    better: 'By years left, the world is younger than in 1950', why: 'Measure from the other end. In 1950 nine of 100 people had fewer than 15 years left, by the death rates of their time. In 2023 it was seven, because people of 65 have more years ahead of them now.', ch: 'old',
    almost: { ages: 'The line below it has told you: 65 or older. Ask why 65.', later: 'Fewer births do make a crowd older. But who says where old begins?' } },
  { old: '277,000 more deaths than expected', fact: 'Germany, 2020 to 2022.', ask: 'expect', hint: 'In this headline the deaths were counted. The other number was not.',
    better: '277,000 more deaths, or 137,000, or 5,500', why: '277,000 more than in three average years between 2015 and 2019. Allow for a population that has grown older, and 5,500 remain. Allow also for death rates that had been falling by about 1% a year, and it is 137,000.', ch: 'excess',
    almost: { ages: 'A good one. An older population has more deaths, and that alone changes the number. But who decided what to compare with?', whom: 'Nearly. The comparison is an average of five earlier years. Who chose it?' } },
];
const ORDER = ['later', 'ages', 'expect', 'whom', 'ruler', 'left'];

export default function (root) {
  const box = root.querySelector('.press'), title = id => document.getElementById(id)?.dataset.toc, words = s => s.split(' ');
  let n = 0, since = 0;   // since: when the page last changed under the pointer; the second half of a double click must not answer
  const hasty = () => performance.now() - since < 500;
  const dots = SIX.map(() => h('li')), where = h('span'), old = h('span', { class: 'old' }), head = h('p', { class: 'head', tabindex: -1 }, old), slot = h('div', { class: 'head slot', 'aria-live': 'polite' }), cards = h('div', { class: 'cards' }), reply = h('div', { class: 'reply', 'aria-live': 'polite' });
  const ask = h('p', { class: 'ask' });
  /** What is new may stand outside the window: `e` above its upper edge, or `end` below its lower one. `e` stays in view. */
  const bring = (e, end = e) => { const m = innerHeight * 0.06, a = e.getBoundingClientRect().top, b = end.getBoundingClientRect().bottom + m - innerHeight, y = a < 0 ? a - m : Math.min(Math.max(0, a - m), Math.max(0, end === e ? 0 : b)); if (y) scrollBy({ top: y, behavior: clock.still ? 'instant' : 'smooth' }); };

  function show() {
    const q = SIX[n]; since = performance.now(); dots.forEach((d, i) => { d.className = i < n ? 'done' : i === n ? 'on' : ''; }); where.textContent = `Invented headline ${n + 1} of ${SIX.length}`;
    head.classList.remove('struck'); old.textContent = q.old; slot.replaceChildren(h('p', { class: 'fact' }, q.fact)); ask.textContent = 'What would you ask?'; reply.replaceChildren(); cards.classList.remove('over');
    cards.replaceChildren(...ORDER.map(k => { const b = h('button', { type: 'button', onclick: () => pick(k, b) }, ASK[k][0]); return b; }));
  }

  function pick(k, b) {
    const q = SIX[n]; if (hasty() || cards.classList.contains('over') || b.classList.contains('no')) return;
    if (k !== q.ask) { b.classList.add('no'); b.setAttribute('aria-disabled', 'true'); reply.replaceChildren(h('p', {}, q.almost?.[k] || `“${ASK[k][0]}” ${ASK[k][1]}. ${q.hint}`)); bring(cards, reply.lastChild); return; }
    since = performance.now(); cards.classList.add('over'); b.classList.add('yes'); for (const x of cards.children) if (x !== b) x.setAttribute('aria-disabled', 'true'); dots[n].className = 'done'; head.classList.add('struck'); ask.textContent = 'One question later:';
    const late = clock.still ? 0 : 700, line = h('p', { class: 'new', style: 'margin:0' }); words(q.better).forEach((w, i) => line.append(h('span', clock.still ? { style: 'animation:none;opacity:1;transform:none' } : { style: `animation-delay:${late + i * 75}ms` }, w), ' ')); slot.replaceChildren(line);
    const last = n === SIX.length - 1, name = title(q.ch), next = h('button', { type: 'button', class: 'btn', onclick: () => { if (hasty()) return; n = last ? 0 : n + 1; show(); head.focus({ preventScroll: true }); bring(box); } }, last ? 'Start again' : 'Next headline');
    reply.replaceChildren(h('div', {}, h('p', {}, q.why), name ? h('p', {}, 'The whole story: ', h('a', { href: '#' + q.ch }, name)) : '', last ? h('p', {}, h('b', {}, 'Six questions. They work on tomorrow’s headlines, too.')) : ''), next); bring(slot, innerWidth > 700 ? reply.firstChild : next);
  }

  box.replaceChildren(h('div', { class: 'bar' }, where, h('ol', { 'aria-hidden': 'true' }, ...dots)), head, slot, ask, cards, reply);
  show();
}
