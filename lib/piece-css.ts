/** The look of a sheet. The app and every saved board use this same text, so the two cannot drift apart. */
export const pieceCss = `
.artboard, .artboard * { box-sizing: border-box; }
.artboard { position: relative; overflow: hidden; font-family: "Schibsted Grotesk Variable", "Segoe UI", system-ui, sans-serif; line-height: 1.35;
  --ink: #1b1a17; --soft: #5d584d; --paper: #fffefb; --cord: #8a5a2b; --sound: #365a87; --rule: #1b1a1733;
  color: var(--ink); background: #e9e4d8 var(--ground, none) 0 0 / 1100px; text-align: left; }
.artboard :is(h1, p, ol, ul) { margin: 0; padding: 0; }
.artboard button { font: inherit; color: inherit; border: 0; padding: 0; }
.artboard .field-of-work { position: relative; }
.artboard .item { position: absolute; }
.artboard .item > img { display: block; width: 100%; height: 100%; object-fit: cover; }
.artboard .picture { box-shadow: 0 2px 5px #00000030, 0 12px 26px #00000024; }
.artboard .number { position: absolute; left: 0; bottom: 0; min-width: 24px; padding: 2px 6px; font-size: 14px; font-style: normal; font-weight: 600; text-align: center; background: var(--paper); color: var(--ink); }
.artboard .film { display: flex; flex-direction: column; justify-content: flex-end; padding: .9em 1em; background: #1b1a17; color: #f6f3ec; }
.artboard .film > span { max-height: 2.7em; overflow: hidden; font-weight: 600; }
.artboard .film > small { color: inherit; font-size: .8em; opacity: .8; }
.artboard .film .number { left: auto; right: 0; }
.artboard .slip, .artboard .words { display: flex; flex-direction: column; justify-content: center; padding: .95em 1.2em; background: var(--paper); box-shadow: 0 1px 4px #00000030; }
.artboard .slip small { color: var(--soft); font-size: .74em; }
.artboard .words { font-weight: 560; }
.artboard .words .number, .artboard .slip .number { left: auto; right: 0; background: none; color: var(--soft); }
.artboard .question { font-weight: 640; }
.artboard .sound { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto 1fr; column-gap: .7em; }
.artboard .sound p { grid-column: 2; align-self: end; display: flex; justify-content: space-between; gap: .8em; font-size: 1em; font-weight: 600; }
.artboard .sound p span:first-child { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.artboard .sound p span:last-child { font-weight: 400; font-variant-numeric: tabular-nums; }
.artboard .sound > svg { grid-column: 2; width: 100%; height: 100%; min-height: 0; overflow: visible; }
.artboard .sound .play { grid-row: 1 / 3; align-self: center; width: 2.9em; height: 2.9em; }
.artboard .strung { fill: none; stroke: var(--sound); stroke-width: 2.4; stroke-linecap: round; opacity: .42; }
.artboard .strung .top { stroke-width: 3.4; }
.artboard .strung .knot { stroke-width: 5.4; }
.artboard .strung.past { opacity: 1; clip-path: inset(-20% calc(100% - var(--at, 0) * 100%) -20% -5%); }
.artboard .play { display: grid; place-items: center; border-radius: 50%; background: var(--sound); color: #fff; cursor: pointer; }
.artboard .play svg { width: 42%; height: 42%; fill: currentColor; min-height: 0; }
.artboard .play .stop, .artboard .play[data-on] .go { display: none; }
.artboard .play[data-on] .stop { display: block; }
.artboard .picture > .play { position: absolute; right: 10px; bottom: 10px; width: 46px; height: 46px; box-shadow: 0 0 0 3px #ffffffd9; }
.artboard .item > .roll { position: absolute; inset: 0; margin: auto; width: 3.9em; height: 3.9em; right: 0; bottom: 0; background: #1b1a17e0; color: #fff; box-shadow: 0 0 0 3px #ffffffd9; }
.artboard .film > .roll { margin-top: 12%; }
.theatre { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; background: #100f0df2; color: #f6f3ec; font: 15px/1.4 "Schibsted Grotesk Variable", "Segoe UI", system-ui, sans-serif; }
.theatre > :is(iframe, video) { width: min(100%, 1180px, calc((100vh - 120px) * var(--shape))); aspect-ratio: var(--shape); border: 0; background: #000; }
.theatre > p { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 22px; margin: 0; }
.theatre a { color: inherit; }
.theatre button { padding: 8px 16px; border: 1px solid currentColor; border-radius: 4px; background: none; color: inherit; font: inherit; cursor: pointer; }
.artboard .item[data-play] { cursor: pointer; }
.artboard .item[data-on], .artboard .item:has(> .play[data-on]) { outline: 4px solid var(--sound); outline-offset: 4px; }
.artboard .ties { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; fill: none; stroke: var(--cord); stroke-width: 4.5; stroke-linecap: round; }
.artboard .ties circle { fill: var(--cord); stroke: none; }
.artboard .plaque { position: relative; display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 26px 56px; align-items: start; padding: 30px 48px 40px; }
.artboard .plaque h1 { font-size: 46px; line-height: 1.05; font-weight: 660; letter-spacing: -.02em; overflow-wrap: anywhere; }
.artboard .plaque .medium { margin-top: 6px; font-size: 20px; color: var(--soft); }
.artboard .plaque .intent { margin-top: 14px; font-size: 20px; max-width: 34em; white-space: pre-line; }
.artboard .plaque ol { list-style: none; columns: 2; column-gap: 32px; font-size: 14.5px; }
.artboard .plaque ol li { break-inside: avoid; padding: 0 0 7px 26px; text-indent: -26px; overflow-wrap: anywhere; }
.artboard .plaque ol b { display: inline-block; width: 26px; text-indent: 0; }
.artboard .plaque a { color: var(--ink); }
.artboard .plaque ol:only-child { grid-column: 1 / -1; }
.artboard .palette { grid-column: 1 / -1; display: flex; list-style: none; }
.artboard .palette li { position: relative; flex: 1; }
.artboard .palette .swatch { display: block; width: 100%; height: 58px; cursor: copy; }
.artboard .palette span { display: block; padding-top: 5px; font-size: 14px; color: var(--soft); font-variant-numeric: tabular-nums; }
.artboard[data-format="tall"] .plaque, .artboard[data-format="square"] .plaque { grid-template-columns: minmax(0, 1fr); }

.artboard[data-look="cloth"] .picture { border: 9px solid var(--paper); border-radius: 2px; }
.artboard[data-look="cloth"] .picture .number { left: -9px; bottom: -9px; }

.artboard[data-look="wall"] { background-color: #efece5; background-size: 1400px; }
.artboard[data-look="wall"] .picture, .artboard[data-look="wall"] .slip { rotate: var(--tilt, 0deg); }
.artboard[data-look="wall"] :is(.picture, .slip)::before { content: ""; position: absolute; z-index: 1; top: -13px; left: calc(50% - 44px); width: 88px; height: 26px; background: #e8cf7ec4; }
.artboard[data-look="wall"] .slip { background: #f7e9a6; }
.artboard[data-look="wall"] .words { background: none; box-shadow: none; font-size: 1.05em; }
.artboard[data-look="wall"] { --cord: #b3261e; --sound: #8c2f25; }

.artboard[data-look="page"] { background: #fff; --soft: #6a675f; --cord: #1b1a17; --sound: #1b1a17; }
.artboard[data-look="page"] :is(.picture, .slip, .words) { box-shadow: none; }
.artboard[data-look="page"] .slip, .artboard[data-look="page"] .words { background: #fff; border-top: 3px solid var(--ink); padding-left: 0; }
.artboard[data-look="page"] .ties { stroke-width: 1.6; }
.artboard[data-look="page"] .plaque { border-top: 1px solid var(--rule); }

.artboard[data-look="darkroom"] { background: #161412; --ink: #f4efe6; --soft: #b5ab9c; --paper: #26221f; --cord: #e4573d; --sound: #e4573d; }
.artboard[data-look="darkroom"] .picture { box-shadow: 0 0 0 1px #f4efe640; }
.artboard[data-look="darkroom"] :is(.slip, .words) { box-shadow: none; }
.artboard[data-look="darkroom"] .words { background: none; }
.artboard[data-look="darkroom"] .number { background: #161412; }
.artboard[data-look="darkroom"] .play { color: #161412; }
.artboard[data-look="darkroom"] .picture > .play { box-shadow: 0 0 0 3px #161412; }
.artboard[data-look="darkroom"] .item > .roll { color: #fff; }
.artboard.printed .picture > .play:not(.roll) { display: none; }
.artboard.printed .strung.past { clip-path: none; }
`;
