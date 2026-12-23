# How this page is made

*Every life is a line* is a static site: plain HTML, CSS and ES modules, no framework, no tracking, no third-party requests.
Every chapter is three files with the same id:

| file | what |
|---|---|
| `src/chapters/<id>.html` | the text and structure (one `<section>`) |
| `js/chapters/<id>.js` | the drawing: `export default async function (ctx) { ... return { step, frame, resize } }` |
| `css/ch/<id>.css` | optional, every selector starts with `#<id>` |

`node tools/build.mjs` assembles `index.html` from `src/index.html` and the chapters. Nothing else is compiled.
`node tools/serve.mjs` serves the folder; `http://127.0.0.1:8000/dev.html?ch=<id>` shows one chapter without building.

## The visual grammar (rules, not suggestions)

1. **Colour means age.** `theme.age(35)` is the colour of a 35-year-old: yellow, orange, coral, raspberry, plum, violet, night blue. Anything that has an age wears it: people, lines, bars of a pyramid, dots of the dead (age at death), countries (their median age). A curve over age is stroked with a horizontal age gradient (`ageGradient(g, theme, x0, x100, 1, true)`), a picture with age on the vertical axis with a vertical one.
2. **Things without an age are ink**, or `theme.accent` for the one thing that matters now. A second series is ink too: thinner, dashed or lighter, and labelled directly on the line. Never a rainbow of categories, never a colour legend for countries.
3. **Green is the reader** (`theme.you`) and nothing else.
4. **Women and men** are told apart by position and words (women right, men left in a pyramid), never by pink and blue.
5. A **birth** is a dot appearing at age 0. A **death** is a dot that stops, in the colour of its age, and quietly fades or settles. No skulls, no crosses, no red alarm. A **period** is a vertical cut, an **age** a horizontal cut, a **cohort** a diagonal band, everywhere.
6. **Motion explains.** The same marks move from one meaning to the next; do not cross-fade between unrelated pictures if the marks can travel. Every step begins with something moving that the text is talking about. Ambient motion is allowed only where flow is the subject.
7. **Label things where they are.** Direct labels, few and large enough: 14 to 15 px for axes, 16 to 18 px bold for what matters, big numbers in Besley. Labels never collide, never leave the stage, never sit on busy marks without a halo.
8. Axes are quiet: thin `theme.rule` grid, no boxes, no frames, no second y axis. Zero lines are `theme.ink3`.
9. The drawing fills `ctx.box`. A small chart floating in white is a failure; so is a crowded one.
10. No cards with borders, no drop shadows, no gradients except the age ramp, no emoji, no icons for decoration, no uppercase eyebrows.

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
On wide screens the text column is on the left and `ctx.box` is the free area to its right. Below 1000 px the stage sticks to the top (56% of the height, 52% on phones) and the text scrolls under it: **every picture has to work in a 390 x 440 px stage too.**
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
  ui.country(box, { value: ctx.home, on: async id => { ... ctx.invalidate(); } });

  let x, y;                                        // scales, rebuilt in resize()
  return {
    resize() { const b = ctx.box; x = linear([0, 100], [b.x, b.r]); ... },
    step(i, prev) { v.to({ logK: i >= 1 ? 1 : 0 }, { dur: 1200 }); },  // declarative: must be right after ANY jump
    frame(dt, now) { const g = ctx.g; g.clearRect(0, 0, ctx.W, ctx.H); ...; return stillMoving; },
    you(p) { },                                    // the reader changed birth year or country (may be null)
  };
}
```

* `ctx.g` 2D context in CSS pixels; `ctx.W, ctx.H`; `ctx.box {x, y, w, h, r, b, cx, cy}`; `ctx.compact` (stacked layout), `ctx.phone`.
* `ctx.step` current step; `ctx.stepTime` ms since it began (1e9 when motion is off). Choreograph with it: `ease.out(clamp((ctx.stepTime - i * 3) / 700))`.
* `ctx.values({...})` -> `v.to({a: 1}, {dur, delay, ease})`, `v.set({...})`, read `v.a`, `v.target('a')`. `ctx.series(n, init)` -> `s.to(array, {dur, stagger: i => ms, ease})`, `s.set(array)`, read `s.v[i]`. Interrupting them is always safe.
* `frame` runs only when something changed: an animated value moves, the pointer moves, a control changed, `ctx.invalidate()`, or the last `frame` returned `true`. Return `true` while time-based motion is running and `false` afterwards. Draw everything from state each time; the canvas can be thrown away and recreated at any moment.
* Time comes from `ctx.now`, `ctx.stepTime`, `dt`. Never use `Date.now()`, `setTimeout`, CSS animations or `requestAnimationFrame` for motion: the reader can switch motion off, and tests freeze the clock.
* `ctx.onPointer({ move(p), leave(), grab(p), drag(p), drop(p), tap(p) })`: return something truthy from `grab` only when the pointer is on something draggable (otherwise touch readers cannot scroll the page). `ctx.cursor('grab')`. Everything that can be dragged also has a slider or button.
* `ctx.tip.show(x, y, html)`, `ctx.tip.hide()`.
* `ctx.add(tag, attrs, ...children)` puts HTML over the stage; `ctx.place(el, {left, top, right, bottom})`. Useful classes: `big` (hero number), `ghost` (huge faint year), `readouts`, `legend`, `hint` ("drag the curve").
* `ctx.numbers(() => ({ caption, head: [...], rows: [[...]] }))` adds "The numbers behind the picture", a table of the current state. Every chapter with data has one.
* `ctx.describe('...')` updates the text alternative of the canvas when the picture changes meaning.
* `ctx.you.get()` -> `{born, country}` or `null`; `ctx.you.age()`; `ctx.home` -> the reader's country or 'DEU'.
* `ctx.still` is true when motion is off: finished states only.

Controls (`ui`, all native inputs, all return a handle with `.value` and `.set(v, fire)`):
`ui.range(parent, {label, min, max, step, value, format, on})`, `ui.choice(parent, {label, options: [[value, text]], value, on})`, `ui.country(parent, {label, value, aggregates, on})`, `ui.select(...)`, `ui.toggle(...)`, `ui.button(parent, {label, kind: '' | 'quiet' | 'accent', icon: 'play' | 'again', on})`, `ui.scrub(parent, {label: 'Year', min, max, value, speed, on})` (slider with play button; values are fractional while playing), `ui.readout(parent, {value, label})`, `ui.legend(parent, items)`, `ui.row(parent)`.

Drawing (first argument is the context): `text(g, str, x, y, {size, weight, face: 'text' | 'display' | 'math', color, align, base, halo, alpha, rotate, italic})`, `block` (wrapped text), `line`, `dot(g, x, y, r, color, ring)`, `curve(g, n, i => [x, y], color, width)`, `area(g, n, i => [x, y], y0, fill, alpha)`, `arrow`, `callout(g, {x, y, tx, ty, lines, color, halo})`, `axisX(g, scale, y, {ticks, format, color, rule, label, grid})`, `axisY(...)`, `person(g, x, y, height, age, color)` (a figure that grows with age, a dot when small), `roundRect`.
Scales: `linear([d0, d1], [r0, r1])`, `log(...)`, `mixScale(a, b, k)`; `.invert`, `.ticks(n)`.
Numbers: `fmt.int, fmt.num(v, d), fmt.big, fmt.short, fmt.pct(share, d), fmt.signed, fmt.oneIn(p)`.
Data: see the header of `js/kit/data.js` and `data/SOURCES.json`. Demographic methods: `js/DEMOG.md`. Use `demog.*` instead of writing your own life table.

## Looking at your work

```
node tools/shot.mjs <id>                                        # every step, desktop
node tools/shot.mjs <id> --step all --size desktop,pane,phone   # all layouts
node tools/shot.mjs <id> --step 2 --film 0,150,300,600,900,1500,2500 --cols 4   # a filmstrip of one transition
node tools/shot.mjs <id> --step last --eval "..."               # after changing a control
   --you 1985,DEU   --hover 900,400   --drag 700,500,900,300   --still   --head   --full   --out /path/file.png
```

The tool freezes the page clock and steps it, prints errors, warnings, horizontal overflow and JavaScript time per frame. Budget: average under 6 ms, worst under 30 ms after the first frame.

## The text

British spelling. Short sentences, concrete nouns, exact numbers with year and place. Explain a term the first time it appears and mark it with `<dfn>`. The reader is clever and new to this. Warm, dry, unhurried; never cute about death, never a slogan. No em dashes, no exclamation marks, no rhetorical questions in a row, no "not X but Y", no "imagine", no "let's". Say "people", "women", "children", and say where numbers are estimates, projections or simulations. Do not moralise about how many children people have or where they live.
