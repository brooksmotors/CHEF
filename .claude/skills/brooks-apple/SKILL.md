---
name: "brooks-apple"
description: "The design brief for every screen of the Brooks app and website: what is fixed, what is free, how to make it beautiful, and where we differ from Apple and from Emil Kowalski's skills. Load it first for any UI work; hig.md beside it is the Apple reference per piece (buttons, sheets, menus, forms, lists, drag, accessibility, Mac, dark mode)."
---

# Brooks design brief

Make visuals look better: a screen people want to look at, not only a correct one. Think of the best Apple app for this
job, aim at that level, and make it clearly about this car and this workshop.

## Before drawing

1. One sentence: who opens this screen, and what must they know or do within three seconds? That answer is the largest
   thing on the screen, in the first view on the phone too. Check that no other line on the screen contradicts it.
2. For an existing screen: list every control, menu, badge and piece of data on it, phone and Mac. After designing, tick
   each one: still there, or moved to a named place. Nothing disappears silently.
3. The newest look Brooks approved for this screen or its blocks is the starting point (project memory, `mockups/`, git log).
4. Read `docs/agents/hig/<pattern>.md` for a new behaviour, and only the sections of `hig.md` for the pieces you use.

## Fixed

- Pieces and measures from the kit: `src/app/ui` (`README.md`, `tokens.css`). Type, spacing, corners, colour and motion
  are tokens; a missing piece becomes a block, never a page's own copy.
- One blue accent (#0071e3; small blue text #0066cc), white cards on light grey, system font, the hand-drawn line icons,
  one icon per concept. Light and dark.
- 44 px press area, 4.5:1 text contrast, nothing cut off or overlapping, meaning never by colour alone.
- One primary action per screen. A tap keeps the promise of its name, and what can be tapped looks it. One place per thing.
- Phone: floating bottom bar with the existing tabs. Mac: rail on the left, full width, content side by side.
- Inner corner radius = outer radius minus padding. Euro sign before the amount.
- A tile shows a real picture or preview, never only an icon. Cut-outs have clean edges.
- Real data only. A line, scale or meter tells the truth: everything the headline names is on it, in the right order.

## Brooks turned down before

Grey empty boxes, a big "0", orange nags for missing data, extra chrome, taller rows in dense lists, two controls for one
thing, every filter laid out as a row of chips, steps you can only look at. The longer taste list is in
`brooks-style-judge`; settled differences from Apple are in `docs/agents/apple-way.md` part 3.

## Free, and yours to decide

Composition, hierarchy, scale, rhythm, which thing is large, how the photo is used, how data is drawn, what goes one level
deeper (say what moved). Avoid the default look of generated pages: a grid of equal cards, cream backgrounds, italic
accent words, numbered section labels, small capitals above every heading, monospace labels, gradient blobs.

## After drawing

Look at your own screenshots at 390x844 and on the Mac, the whole page and a zoom on edges and small text, and improve
until you would show it. Then `brooks-style-judge` measures it. A new screen or other look goes to Brooks as one picture
before building, through the coordinator.

## Motion

Load `emil-apple-design` for gestures, springs and materials, `emil-animate` to build motion, `emil-review-animations` to
judge it. They are copies (MIT), refreshed weekly by `node scripts/apple/emil-sync.mjs --pull`; never edit them here. This
file wins over them, and `docs/agents/apple-way.md` part 3 wins over both.

## Where we differ from Emil

| Emil says | We do | Who, when |
|---|---|---|
| Follow `prefers-reduced-motion` and `prefers-reduced-transparency` (his section 14) | Motion and glass stay the same for everyone; do not add those media rules. `prefers-contrast: more` IS answered: near-solid backgrounds, a contrasting border, stronger text. Nothing flashes more than three times a second | Brooks, 2026-10-27 |
| Scroll edge effects, not hard dividers (his section 12) | The top bar has a hard edge, no fade, where it holds buttons and text | Brooks, 2026-11-15 |
| Tracking: large text negative, small text positive (his section 15) | For SF Pro follow Apple's own table (section 36): small text looser, 13-23 pt tighter, Display from 24 pt slightly positive again. For a custom face tighten large headings, body near 0 | Claude, 2026-11-19, from Apple's typography page |
| Respect the text-size setting (Dynamic Type) | Zoom is locked app-wide; reading lists have their own text size buttons | Brooks, 2026-10-15 |
| Confirmation only for irreversible actions | Same, and deleting an order still asks (the parts on it go too) | Claude, 2026-10-27, told to Brooks |

The other choices (euro before the amount, the blue picked row on the Mac, chips on one line, compact chat rows,
44 press area without a 44 row, no AI line) differ from Apple, not from Emil: they
are in `docs/agents/apple-way.md` part 3. The picture of all of them side by side is
`docs/agents/emil-vs-brooks.html`.
