# How this page is made

*Every life is a line* is a static site: plain HTML, CSS and ES modules, no framework, no tracking, no third-party requests.
Every chapter is three files with the same id:

| file | what |
|---|---|
| `src/chapters/<id>.html` | the text and structure (one `<section>`) |
| `js/chapters/<id>.js` | the drawing: `export default async function (ctx) { ... return { step, frame, resize } }` |
| `css/ch/<id>.css` | optional, every selector starts with `#<id>` |

`node tools/build.mjs` assembles `index.html` from `src/index.html` and the chapters, joins `css/ch/*.css` into `css/chapters.css` and writes the contents map. Nothing else is compiled.
The seven parts open with full-screen posters: `js/chapters/openers.js`.
`node tools/serve.mjs` serves the folder; `http://127.0.0.1:8000/dev.html?ch=<id>` shows one chapter without building.

## The visual grammar (rules, not suggestions)

1. **Colour means age.** `theme.age(35)` is the colour of a 35-year-old: yellow, orange, coral, raspberry, plum, violet, night blue. Anything that has an age wears it: people, lines, bars of a pyramid, dots of the dead (age at death), countries (their median age). A curve over age is stroked with a horizontal age gradient (`ageGradient(g, theme, x0, x100, 1, true)`), a picture with age on the vertical axis with a vertical one. Where age runs to the right, the strip of age colours lies under the axis (`ageStrip(g, x0, x1, y, theme, { ticks: [0, 20, 40, 60, 80, 100], label: 'age' })`).
2. **Things without an age are ink**, or `theme.accent` for the one thing that matters now. A second series is ink too: thinner, dashed or lighter, and labelled directly on the line. Never a rainbow of categories, never a colour legend for countries.
3. **Green is the reader** (`theme.you`) and nothing else.
4. **Women and men** are told apart by position and words (women right, men left in a pyramid), never by pink and blue.
5. A **birth** is a dot appearing at age 0. A **death** is a dot that stops, in the colour of its age, and quietly fades or settles. No skulls, no crosses, no red alarm. A **period** is a vertical cut, an **age** a horizontal cut, a **cohort** a diagonal band, everywhere.
6. **The future is dotted.** Whatever is a projection (after 2023 in the UN's data) is drawn dotted or hollow, and the word “projection” stands beside it once. What is simulated says so, too.
7. **Motion explains.** The same marks move from one meaning to the next; do not cross-fade between unrelated pictures if the marks can travel. Every step begins with something moving that the text is talking about. Ambient motion is allowed only where flow is the subject.
8. **Label things where they are.** Direct labels, few and large enough: 14 to 15 px for axes, 16 to 18 px bold for what matters, big numbers in Besley. Labels never collide, never leave the stage, never sit on busy marks without a halo.
9. Axes are quiet: thin `theme.rule` grid, no boxes, no frames, no second y axis. Zero lines are `theme.ink3`.
10. The drawing fills `ctx.box`. A small chart floating in white is a failure; so is a crowded one.
11. No cards with borders, no drop shadows, no gradients except the age ramp, no emoji, no icons for decoration, no uppercase eyebrows.

## The HTML of a chapter

```html
<section class="chapter light p2" id="pyramid" data-ch="pyramid" data-toc="The shape of a country">
  <header class="ch-head">
    <h2>The shape of a country</h2>
    <p class="lede">One paragraph, two or three sentences, that makes the reader want the answer.</p>
  </header>
  <div class="scrolly">                       <!-- add class "flip" to put the text on the right -->
    <div class="stage"><canvas aria-label="What the picture shows, in a sentence"></canvas></div>
    <div class="steps">
      <div class="step"><div><h3>Short headline</h3><p>Two to five short sentences.</p></div></div>
      ...
      <div class="step"><div><h3>Try it</h3><p>What to do and what to look for.</p><div class="controls"></div></div></div>
    </div>
  </div>
  <div class="ch-foot">
    <p class="keep">The one sentence to remember.</p>
    <div class="notes">
      <details class="maths"><summary>The maths</summary><div class="body"> ... native MathML ... </div></details>
      <details class="sources"><summary>Sources</summary><div class="body"><p>Data, method, references with DOI links.</p></div></details>
    </div>
  </div>
</section>
```

Ground and accent come from the part: parts 1 to 4 are `light p1` ... `light p4`, parts 5 to 7 are `dark p5` ... `dark p7`.
The shape of the window decides about the layout; `css/base.css`, `beside()` and `measure()` in `js/kit/scene.js` ask the same questions.

* **About as wide as high, or wider (9:10), from 1000 px on:** the text column stands over the picture, on the left, and `ctx.box` is the free area to its right. Between 1200 and 1000 px the column gives way first, so that the box keeps about 600 px. In a high window (1280 x 1024, a tablet) the stage is lower than the window and stands in its middle: a box is never much higher than wide. Only `.scrolly.high` keeps the full height (the opening).
* **The same shape, but narrower** (half a screen, a phone held sideways): text on the left, picture on the right, in a stage of 55% of the width, at most 65% as high as the window is wide. `ctx.phone` is true there: 960 x 950 gives a stage of 528 x 624 px, a phone on its side one of 464 x 390.
* **Higher than wide** (phones, tablets held upright, a narrow pane): the stage sticks to the top (56% of the height, 52% on phones) and the text scrolls under it. **Every picture has to work in a 390 x 440 px stage too.**
`<output data-out="e0"></output>` in the text is filled by `ctx.out('e0', '82.3')`, so text and picture always agree.

## The scene API

`import { clamp, lerp, ease, fmt, linear, log, text, line, dot, person, curve, area, axisX, axisY, callout, ageGradient, h, data, demog, TODAY } from '../kit/index.js';`

```js
export default async function (ctx) {
  const { theme, ui } = ctx;
  const c = await data.country(ctx.home);          // load what the first picture needs before returning
  const v = ctx.values({ logK: 0, pile: 0 });      // named animated numbers
  const bars = ctx.series(101);                    // an animated array

  const box = ctx.controls();                      // the .controls element in the last step
  const who = ui.country(box, { value: ctx.home, on: id => { ... } });      // its figures are loaded by now: await data.country(id) answers at once

  let x, y;                                        // scales, rebuilt in resize()
  return {
    resize() { const b = ctx.box; x = linear([0, 100], [b.x, b.r]); ... },
    step(i, prev) { v.to({ logK: i >= 1 ? 1 : 0 }, { dur: 1200 }); },  // declarative: must be right after ANY jump
    frame(dt, now) { const g = ctx.g; g.clearRect(0, 0, ctx.W, ctx.H); ...; return stillMoving; },
    you(p) { who.set(ctx.home, true); },           // the reader changed birth year or country (p may be null)
  };
}
```

* `ctx.g` 2D context in CSS pixels; `ctx.W, ctx.H`; `ctx.box {x, y, w, h, r, b, cx, cy}`; `ctx.compact` (window below 1000 px), `ctx.phone` (stage below 600 px).
* `ctx.step` current step; `ctx.stepTime` ms since it began (1e9 when motion is off). Choreograph with it: `ease.out(clamp((ctx.stepTime - i * 3) / 700))`.
* `ui.country(..., { about: 'deaths' })` in charts of deaths, `about: 'people'` in charts of people: a note under the picker says where the UN's figures for that country are known to be weak or come from a model.
* `outlook(c, born, now)` -> `{ f, m, ages, left }`: the ages that half of the women and half of the men of a birth year will pass if they are alive today, by cohort. Use it wherever the reader's own future appears, so that every chapter gives the same answer.
* `c.the` is the name inside a sentence ("the Netherlands"), `c.name` the name on a label.
* `ctx.values({...})` -> `v.to({a: 1}, {dur, delay, ease})`, `v.set({...})`, read `v.a`, `v.target('a')`. `ctx.series(n, init)` -> `s.to(array, {dur, stagger: i => ms, ease})`, `s.set(array)`, read `s.v[i]`. Interrupting them is always safe. A value that still waits for its delay from an earlier step starts sooner when it is asked again with a shorter one; within one step the first word counts, so a closing `v.to(rest)` leaves the films of the step alone.
* `frame` runs only when something changed: an animated value moves, the pointer moves, a control changed, `ctx.invalidate()`, or the last `frame` returned `true`. Return `true` while time-based motion is running and `false` afterwards. Draw everything from state each time; the canvas can be thrown away and recreated at any moment.
* `const wall = ctx.plate()` -> `wall(g, key, q => { ... }, { box, x0, x1, at, more })`: a picture that is dear to draw and stands still. It is painted once, again only when `key` or the stage has changed, and copied in every frame. What grows is shown strip by strip (`x1`), what moves is moved as a picture (`at`), what arrives is painted on top (`more`). Hundreds of lines never go into one path: 430 lines with a gradient take Firefox 66 ms in one path, 35 ms one by one and 0.4 ms as a plate.
* Nothing may hold the page up for more than 50 ms. While loading, `await ctx.pause()` between pieces of work (it gives way to the browser after 12 ms). `resize` may be a generator: it is worked off in slices and nothing is drawn until it is done. A calculation that is needed both ways is a generator too, run by `atOnce(it)` or `slowly(it)` from the kit.
* Far from the reader a scene gives its canvas back. A chapter with large pictures of its own drops them in `sleep()`, returned next to `resize`; when the reader comes back, `resize` runs again.
* **Whatever takes time, `on` returns as a promise**, in every control. Then the control waits for it: of several quick choices only the last one counts, and if the figures do not arrive the control goes back to what the picture shows and says so in a line below. `on(value, mine)` gets a second argument: after an `await` ask `if (!mine()) return;` before touching the picture. Nothing in `on` may be left half done.
* `ui.country` loads the file of the country before it calls `on`, so `on` never hears of a country whose figures are missing. `file: false` is for chapters that have the figures of all countries at hand. `set(id, true)` does exactly what a reader does who chooses it, with all these precautions: use it for `you`, for "swap" buttons and for a film that needs another country. `set(id)` only moves the control.
* If a whole chapter does not load, its text stays and the stage offers to try again.
* **A control works at any time.** Beside the picture of one step the controls of its neighbours can be in sight. Whoever uses one of them brings its step onto the stage first, so in `on` the step of the control is always `ctx.step`, and even if `step()` puts the control back to its beginning, `on` gets what the reader has chosen; only `you`, a film or a promise may come at another moment, and they must leave the picture of the current step as it is.
* On paper and without scripts (`css/plain.css`) the canvas is replaced by its `aria-label`, so that sentence must say what the first picture shows. An `<output>` needs its first value in the HTML.
* Time comes from `ctx.now`, `ctx.stepTime`, `dt`. Never use `Date.now()`, `setTimeout`, CSS animations or `requestAnimationFrame` for motion: the reader can switch motion off, and tests freeze the clock.
* `ctx.onPointer({ move(p), leave(), grab(p), drag(p), drop(p), tap(p) })`: return something truthy from `grab` only when the pointer is on something draggable (otherwise touch readers cannot scroll the page), and `'x'` when it moves only sideways: then a finger that goes up or down still scrolls. `ctx.cursor('grab')`. Everything that can be dragged also has a slider or button.
* `ctx.tip.show(x, y, html)`, `ctx.tip.hide()`.
* `ctx.add(tag, attrs, ...children)` puts HTML over the stage; `ctx.place(el, {left, top, right, bottom})`. Useful classes: `big` (hero number), `ghost` (huge faint year), `readouts`, `legend`, `hint` ("drag the curve").
* `ctx.numbers(() => ({ caption, head: [...], rows: [[...]] }))` adds "The numbers behind the picture", a table of the current state. Every chapter with data has one.
* `ctx.describe('...')` updates the text alternative of the canvas when the picture changes meaning.
* `ctx.you.get()` -> `{born, country}` or `null`; `ctx.you.age()`; `ctx.home` -> the reader's country or 'DEU'.
* `ctx.still` is true when motion is off: finished states only, also for what moves by itself every few seconds, and also when the reader switches motion off in the middle of a film. A `ui.scrub` that the chapter has started jumps to its end by itself.
* A finger always leaves the stage with the tap. What the tap has shown (`tap`, or `ctx.tip`) stays until the finger touches something else; `leave` comes only then.

Controls (`ui`, all native inputs, all return a handle with `.value` and `.set(v, fire)`):
`ui.range(parent, {label, min, max, step, value, format, on})`, `ui.choice(parent, {label, options: [[value, text]], value, on})`, `ui.country(parent, {label, value, aggregates, about, file, on})`, `ui.select(...)`, `ui.toggle(...)`, `ui.button(parent, {label, kind: '' | 'quiet' | 'accent', icon: 'play' | 'again', on})`, `ui.scrub(parent, {label: 'Year', min, max, value, speed, on})` (slider with play button; values are fractional while playing), `ui.readout(parent, {value, label})`, `ui.legend(parent, items)`, `ui.row(parent)`. `bounds(min, max)` gives a range or a scrub new ends; put a value that lies outside them right yourself.

Drawing (first argument is the context): `text(g, str, x, y, {size, weight, face: 'text' | 'display' | 'math', color, align, base, halo, alpha, rotate, italic})`, `block` (wrapped text), `line`, `dot(g, x, y, r, color, ring)`, `curve(g, n, i => [x, y], color, width)`, `area(g, n, i => [x, y], y0, fill, alpha)`, `arrow`, `callout(g, {x, y, tx, ty, lines, color, halo})`, `axisX(g, scale, y, {ticks, format, color, rule, label, grid})`, `axisY(...)`, `person(g, x, y, height, age, color)` (a figure that grows with age, a dot when small), `roundRect`.
Scales: `linear([d0, d1], [r0, r1])`, `log(...)`, `mixScale(a, b, k)`; `.invert`, `.ticks(n)`.
Numbers: `fmt.int, fmt.num(v, d), fmt.big, fmt.short, fmt.pct(share, d), fmt.signed, fmt.oneIn(p)`.

## Data and methods

Everything is documented in the header of `js/kit/data.js`; where a file came from and what was done to it is in `data/sources/<file>.json`.

```js
const c = await data.country('DEU');          // any country or area, or WLD AFR SSA ASI EUR EUU LAC NAC OCE HIC UMC LMC LIC LDC
c.pop(2023, 'f')[30]                          // women aged 30 on 1 July 2023, persons ('f', 'm', nothing = both); 101 ages, the last is 100+
c.pop1(2023, 'f')                             // the same on 1 January
c.cohorts(1987.4, 'm')                        // {born, lo, hi, n}: people by birth year with their exact ages: bars that ride upwards smoothly
c.mx(2023, 'm'), c.asfr(2023)                 // death rates, births per woman by age
c.at('tfr', 2023), c.series('e0')             // one number; all years 1950 to 2100. Keys: pop pop1 births deaths nat mig cbr cdr cnmr gr dens med tfr nrr mac srb e0 e0f e0m e65 e80 imr q5 q1560 ...
c.count(65, Infinity, 2023), c.younger(41, 2023), c.surface('mx', 'f'), c.netMig(2023), c.rates(2023)      // c.rates feeds demog.project1
const all = await data.indicators();          // all.ids, all.get('DEU', 'tfr') (Float32Array 1950..2100), all.at(id, key, year): keys pop cbr cdr tfr e0 med mig gr q5 mac e65 u15 o65
const list = await data.countries();          // [{id, name, kind, region, sub, income, pop, peak, ...}]
const swe = await data.sweden();              // 1751 to 2100: mx pop total births deaths e0 surface; swe.hmdTo is the last observed year. data.france() from 1816
const any = await data.load('weekly');        // data/weekly.json with packed arrays decoded; other files: lives, land, migration, record, cohort-fertility, heaping, sweden-vitals, unpast
```

A whole-number year means the **middle** of that year: people on 1 July, events of the calendar year. On an axis of calendar time where 2023.0 is 1 January ask for `t - 0.5`. **Estimates end in 2023 (`data.EST`). Everything after is the UN's medium projection: the page has to say so wherever such a number or line is shown.** Units are persons, never thousands.
`TODAY` is the present as a fractional year, read from the clock of the device; `node tools/shot.mjs <id> --date 2031-07-01` shows a chapter as it will look then. The year in sentences and pictures stands still (2026). Only the reader's own age, the line "today" on their own life and what is born or not born yet follow the calendar.

Loading is cheap (a country is about 55 kB) but not instant: load what the first picture needs before returning, the rest when it is chosen, and keep the old picture until the new data are there.

Demographic methods are in `js/demog.js`, described in `js/DEMOG.md` and tested against published values: life tables, Gompertz and Siler fits, frailty, standardisation, Kitagawa, Arriaga, fertility and tempo, projection, stable populations, momentum, gravity, Kaplan-Meier, multistate models, kinship, a seeded random generator (`demog.rng(seed)`). Use them instead of writing your own. Never call `Math.random()`: pictures have to be the same on every visit.

## Motion

* **One idea per step, one movement per idea.** The first sentence of a step names what moves. Main moves last 900 to 1800 ms, small ones 300 to 600, a crowd up to 2500 with a stagger by age, position or distance, so that the eye sees a wave and not a switch.
* Things that travel speed up and slow down (`ease.inOut`), things that arrive slow down (`ease.out`), things that fall speed up and settle with one tiny bounce at most. Only real time passes linearly.
* First the old marks move, then axes and scales, then new labels fade in at rest. Labels never fly. Keep one still reference (a horizon, an axis, a ghost of the state before), otherwise movement cannot be read.
* **Every end state explains itself**, because fast readers see nothing else. A faint trace of the state before lets the difference survive the motion.
* A step can be entered from below or by a jump from the contents: write states as targets, never as sequences that rely on the step before.
* Richness comes from density, overlap, size and slow drift. No glow, blur or shadow, and no particle without a meaning: a dot is always a stated number of people.
* The play step asks for one thing to try and says what to look for. Its first state is already interesting, every change answers within a frame, and there is a way back.

## Looking at your work

```
node tools/shot.mjs <id>                                        # every step, desktop
node tools/shot.mjs <id> --step all --size desktop,tablet,half,pane,phone   # all layouts
node tools/shot.mjs <id> --step 2 --film 0,150,300,600,900,1500,2500 --cols 4   # a filmstrip of one transition
node tools/shot.mjs <id> --step last --eval "..."               # after changing a control
   --you 1985,DEU   --hover 900,400   --drag 700,500,900,300   --still   --head   --full   --out /path/file.png   --below
```

Every step is entered from its neighbour, as a reader would: from the step above, or with `--below` from the step after it, scrolling up. Look at the pictures at full size (`--step 3 --size desktop` gives one picture of 1440 x 900; `--date 2031-07-01` shows the page on another day), not only at the overview: small overlaps are invisible in a contact sheet. The last step stays pinned longer than the others so that its controls can be used in peace.

`node tools/labels.mjs <id>[,<id>] [--size short,phone]` records every label that a chapter draws, 20 seconds after each step has begun (`--ms` for another moment), and reports labels that collide or touch, are cut off, lie under the buttons or the age rail, run into the text, or are too small. With `--sweep` it then moves every slider, list, switch and button of the step through its range, one by one and all together, and looks again each time: the longest country names and the ends of the sliders show what the first picture hides. With `--films` it also watches the first seconds of every step, from above and from below, for words that cross each other. With `--you "-;1985,DEU;1925,SWE;2012,COD"` it does all this for several readers. It does not see labels that lie on lines or dots. The sizes are in `tools/serve.mjs`; any other one can be given as `1180x820`. `short` (1185 x 640) and `low` (1366 x 600) are low laptop windows, `tablet` (1024 x 768) is the narrowest one with the text over the picture and `se` (375 x 553) a small phone with the bars of its browser: most collisions happen there. `tiny` (320 x 568) is a phone whose owner has chosen larger text; nothing may be cut off there, even if it is tight. `half` (960 x 950) is half a screen, `high` (1024 x 1366) a tablet held upright, `side` (844 x 390) a phone held sideways. The buttons take about 235 x 55 px at the top right where the text stands over the picture, and lie at the bottom right elsewhere.

`node tools/check.mjs --ch <id>` checks one chapter: text rules, every step on desktop and phone, every control, errors, empty pictures, speed. `node tools/check.mjs` does it for the whole built page.

The shot tool freezes the page clock and steps it, prints errors, warnings, horizontal overflow and JavaScript time per frame. Budget: average under 6 ms, worst under 30 ms after the first frame.

## The text

British spelling. Short sentences, concrete nouns, exact numbers with year and place. Explain a term the first time it appears and mark it with `<dfn>`. Later mentions in other chapters are linked to the picture dictionary (`src/glossary.mjs`) by the build; you need not do anything for that. The reader is clever and new to this. Warm, dry, unhurried; never cute about death, never a slogan. No em dashes, no exclamation marks, no rhetorical questions in a row, no "not X but Y", no "imagine", no "let's". Say "people", "women", "children", and say where numbers are estimates, projections or simulations. Do not moralise about how many children people have or where they live.
