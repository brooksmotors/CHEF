---
name: "brooks-apple"
description: "Our own layer on top of Emil Kowalski's design skills (copied into the repo as emil-apple-design, emil-animate, emil-review-animations, emil-animation-performance, emil-choreograph): the Human Interface Guidelines for every piece (hit targets, buttons, sheets, alerts, menus, forms, toggles, lists, drag and drop, haptics, feedback and undo, accessibility, Mac pointer and keyboard, navigation, dark mode, writing) and every place Brooks chose differently. Use for all UI work on the Brooks app and website, together with emil-apple-design."
---

# Brooks Apple: our layer on top of Emil's skills

> One door: `docs/agents/apple-way.md`. Brooks, 2026-12-03: "Is het niet beter om zijn skills te gebruiken, die hij
> elke keer update, en daarnaast nog een eigen soort skill te hebben met onze eigen versie en eigen dingen?"

> **Before a new screen or behaviour (Brooks 2026-12-18):** read the short HIG summary of its pattern in `docs/agents/hig/<name>.md` and reuse the block it names; open the real Apple page only when the summary lacks the case or is over 6 months old.

## How the layers work

1. **Emil's skills are the base and are never edited here.** His skills are copied into `.claude/skills/emil-*`
   (MIT), refreshed every week by `node scripts/apple/emil-sync.mjs --pull`, so every thread has them, also a cloud
   thread that starts outside the repo (where a plugin does not load; test 2026-12-03). Before UI work, load `emil-apple-design`
   (motion, springs, gestures, materials, typography: what this file once held as sections 1-17) and, for motion,
   `emil-animate` / `emil-review-animations`.
2. **This file adds what Emil does not have:** Apple's Human Interface Guidelines piece by piece (sections 18-53,
   numbers kept so links like "skill 22" still work) and the Brooks sections at the end.
3. **Where this file and Emil differ, this file wins**, and `docs/agents/apple-way.md` part 3 wins over both. Every
   difference is listed below; a new one is added in the same change that makes it.
4. **Emil changes something:** `node scripts/apple/emil-sync.mjs --pull` (Monday round) refreshes the copies and shows
   what changed since the last look. Taken over silently unless it hits a line below; then Brooks hears about it.

## Show Brooks it was used: the "Ontwerpbasis" line

Every message to Brooks that shows a design, sketch, mockup or visible result opens with one line (Brooks 2026-12-03:
"kan ik dat checken in de thread zelf?"):

> Ontwerpbasis: emil-apple-design + brooks-apple geladen · Apple-tegenhanger: <Apple app or page> · Voorbeelden: <2-3 real apps, or "n.v.t.: <why>">

Only write "geladen" when you loaded both skills with the Skill tool in this session. A missing line tells Brooks the
work skipped the skills.

## New page: look at real apps first

Before sketching a NEW page, find about three comparable real apps yourself on the free public parts of Mobbin and
Pixelpin (no paid account), show them next to the sketch, and say what we take over. Details and why:
`docs/agents/apple-way.md` ("Look at real apps first").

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

# Part 2: the Human Interface Guidelines, translated for the web

Sections 1-17 say how an interface should *feel*. Sections 18-34 say what Apple's Human Interface Guidelines (HIG,
developer.apple.com/design/human-interface-guidelines, read 2026-10-26) require of each piece: buttons, sheets,
forms, drag and drop, haptics, accessibility, the Mac. Numbers are Apple's own; "web:" lines say how to do it in
HTML/CSS/JS. Where a rule is a WCAG 2.2 criterion as well, it is named, because that is what an audit checks.

## 18. Hit targets and spacing

| Platform | Default control | Minimum control |
| --- | --- | --- |
| iPhone, iPad | 44x44 pt | 28x28 pt |
| Mac | 28x28 pt | 20x20 pt |

- **Every button needs a 44x44 pt hit region on touch** (HIG Buttons), even when it *looks* smaller. Web: keep the
  visible circle, grow the press with padding or an absolutely placed `::after` (`inset: -4px`), never by shrinking
  neighbours. WCAG 2.5.8 (AA) asks 24x24 CSS px as the floor everywhere.
- **The Brooks size rule** (Brooks, 2026-10-28: "44 px soms te hoog"; his example: the Claude iPhone app, round
  top buttons about 44 pt, the send bar's buttons about 35 pt): top navigation (back, menu, a header corner) looks
  40-44; a control in a bar, row, chip, segment or toolbar looks 28-36 and gets its 44 press invisibly
  (`HIT` / `HIT_Y` in `src/app/ui/hit.ts`) where the neighbours leave room, never under 24; only a press under 24
  grows where you can see it. Never propose making a bar or row control look 44.
- **Spacing counts as much as size**: about 12 pt between controls that have a bezel (a filled or outlined button),
  about 24 pt around ones that do not (a bare icon, a text link). Two bare icons 8px apart get the wrong taps.
- Inline links inside a sentence are the one exception (WCAG lets them be small); a row of links is not a sentence.
- On the Mac, with a pointer, 28 pt is the default and 20 pt the minimum; a toolbar icon may be smaller than on the
  phone, never smaller than that.

## 19. Buttons

- **Always a press state** on a custom button (HIG: "Without a press state, a button can feel unresponsive"). Web:
  `:active` styles on pointer-down (section 1), plus `:hover` on the Mac and `:focus-visible` for the keyboard.
  A disabled button looks disabled (`aria-disabled` or `disabled`) and says why somewhere near it.
  **Which press (Brooks 2026-12-17, Apple's own):** a filled button darkens, a plain button dims, a glass button swells
  a little (iOS 26), a row greys, a photo tile shrinks a little. Never a shrink on a plain or filled button. All in
  globals.css (`docs/agents/design-system.md`, "The press, as Apple"); a page never writes its own `active:scale-*`.
- **One or two prominent (filled, accent) buttons per view**, for the most likely action. More than two raises the
  cost of every choice.
- **Style, not size, marks the preferred choice.** Two options side by side are the same size; the preferred one
  gets the stronger style.
- **Roles**: primary (accent, answers Return), cancel, destructive (system red). **Never give a destructive action
  the primary role**, even when it is the likely choice: people press a prominent button without reading it.
- **Labels start with a verb** ("Add to Cart", "Send invoice"), a few words. An icon only when the icon is the
  familiar one for that action (share, trash, plus); otherwise a word is clearer. An icon-only button has an
  `aria-label` and, on the Mac, a tooltip (`title`) that says the same.
- **Work that is not instant shows its progress inside the button**: a spinner beside the label, the label turning
  into "Saving..." / "Sending..."; the button cannot be pressed twice meanwhile.
- **Mac**: a button that opens another window, sheet or view ends in an ellipsis ("Export..."). One help button
  (?) per window at most.

## 20. Sheets, popovers and modality

- **Modal only with a clear benefit**, for a short, narrow task. Name the task in the sheet's title.
- **One sheet at a time.** A sheet that would open another closes first; closing a sheet returns to the page, never
  to another sheet. (Brooks's own rule allows a second level inside one popup; never two popups stacked.)
- **Buttons**: Cancel/Close on the leading (left) edge of the sheet's top bar, Done/Save on the trailing (right).
  **Never Done alone**: pair it with Cancel (or Back in a multi-step flow). Never Cancel, Done and Back together.
  **Brooks differs (2026-12-03, house rule 4, `sheet-shell.tsx`):** a phone sheet is as high as its content
  (measured; full only when the content fills it or `large`). A SMALL sheet (fitted; the Mac's middle
  card) has no ✓ on top: Close left + its one blue button right, side by side at its foot, like Apple Pay and
  macOS sheets. A FULL-height sheet keeps Cancel/✕ left and Done/✓ right on top. Never draw a foot or corner of
  your own: pass `action` and the shell decides.
- **Grabber and ✕ as Apple** (Brooks 2026-12-11, "Zoals Apple"; replaces "grabber or ✕" of 2026-12-05): a fitted
  sheet shows the ✕ and no grabber (none on top when Close is at its foot), a resizable sheet the grabber AND the
  ✕, a full one the ✕. `(app)/sheet-top.ts` decides.
- **A grabber on every resizable sheet**; it drags *and* a tap on it cycles the resting heights (detents: medium
  about half, large is full). Content that is better full height (composing, long forms) skips the medium detent.
- **Swipe down dismisses.** With unsaved changes, the swipe (and Cancel, and Esc) asks first with an action sheet
  offering to save, discard or keep editing. A self-saving sheet never asks.
- **Always an obvious way out**: the top-bar button, swipe down, Esc on a keyboard, a click on the dimmed shade.
- **Popovers** (iPad/Mac) for a small amount of content near its button; never on a compact phone screen (use a
  sheet there), never a warning in a popover, one popover at a time, and a click outside both closes it and lets
  that click reach what it was aimed at.
- **Mac**: a sheet opens at a sensible size for its content; something people use repeatedly while watching the
  result (find and replace, an inspector) is a panel beside the content, not a modal sheet.
- Web: `role="dialog"` + `aria-modal="true"` + `aria-labelledby` the title; focus moves into it on open, stays
  inside while open, and returns to the button that opened it on close; the page behind is `inert`.

## 21. Alerts, action sheets and confirmation

- **Alerts sparingly**: only for critical, ideally actionable information. Never at app start, never merely to
  inform, never for a common action that can be undone, **even a destructive one** (offer Undo instead, section 29).
- **Title says the situation** in a few words; informative text only when it adds something; never explain the
  buttons.
- **Button titles are verbs** ("Delete", "Keep"), not OK/Yes/No, unless the alert is purely informative.
- A destructive button is red and always has a Cancel beside it. Esc (and Cmd-. on a Mac keyboard) cancels.
- **Choices about something the person just chose to do** (delete this photo: from this car, or everywhere) are an
  action sheet, not an alert. Short title on one line, destructive choice visibly red, no scrolling.
- Never more than one alert on screen.

## 22. Menus and context menus

- **Labels say what the item does**, succinctly, the same capitalisation everywhere, no articles. An item that needs
  more input before it can act ends in an ellipsis.
- **Most-used first, related items grouped** with separators, submenus at most one level deep.
- **Unavailable items**: dimmed in a regular menu, hidden in a context menu.
- **Toggled items** show their state with a checkmark, or a label that names the current state.
- **Context menus (long press, right click) are shortcuts, never the only way**: every item in one is also reachable
  in the visible interface. Use them consistently: if rows in one list have one, rows in every list have one.
  Show a preview of the thing they act on when it helps. Destructive items are red, and the warning comes before
  the action.
- Web: `role="menu"` / `menuitem`, arrow keys move, Esc closes and returns focus, Return activates; on the Mac the
  `contextmenu` event opens the same menu as the long press on the phone.

## 23. Forms and text entry

- **Ask only what cannot be found out**: prefill from what the app already knows, offer a choice (picker, chips,
  segmented) instead of typing whenever the options are known.
- **A visible label for every field**, not only placeholder text: the placeholder disappears as soon as people type.
  Placeholder text is a hint ("name@example.com"), not the label.
- **The right keyboard**: web `type="email" | "tel" | "url" | "number" | "search"`, `inputmode="decimal" |
  "numeric"`, `enterkeyhint="send" | "next" | "done" | "search"`, and `autocomplete` (`name`, `email`, `tel`,
  `street-address`, `postal-code`, `one-time-code`, `current-password`, `new-password`) so the iPhone offers the
  right keys and AutoFill. A password is `type="password"` and never prefilled.
- **iOS zooms the page into any field under 16px**; keep fields at 16px text even where the label is smaller.
- **Validate as people go**: an email when they leave the field, a username or password while they type, a number
  field accepts only numbers. Say what is wrong next to the field (WCAG 3.3.1), and keep what they typed.
- **Required data is obvious**, and Continue/Next is only available once it is given.
- **Fields stack vertically, evenly spaced, the width of what they will hold** (a postcode field is short).
  Tab order follows the visual order. A clear (x) button at the end of a field that holds a long value.
- **Numbers, dates and money in the person's locale** (`Intl.NumberFormat`, `Intl.DateTimeFormat`); never assume
  a decimal point.
- **Paste and drop are input too**: a photo field accepts a dropped file and a pasted image.

## 24. Toggles, segmented controls and pickers

- **A switch only in a list row** and only for an on/off setting that takes effect at once. Outside a list, use a
  button that toggles (its look changes with its state). Never a label that explains what the switch does: the row
  names the setting. On the Mac a checkbox is the norm; a switch only for a setting you want to stand out.
- Web: `<input type="checkbox" switch>` (Safari 17.4+, degrades to a checkbox elsewhere) gives the real iOS switch
  with `role="switch"`; a custom one needs `role="switch"` + `aria-checked`.
- **Segmented control**: closely related choices that change one view, equal-width segments, nouns, either all text
  or all icons, about five segments at most on a phone. On the Mac, switching whole views is tabs, not a segment.
- **Pickers** for medium-to-long lists of known values in a logical order; dates use the platform's date picker
  (`<input type="date">` on iOS opens the native wheel/calendar); minutes in steps (5 or 15) when exact minutes do
  not matter.
- Mutually exclusive options beyond two are radio buttons or a segmented control, not a column of switches.

## 25. Lists and tables

- **Selecting a row gives immediate feedback** (highlight on press, the selected style while it is open).
- Row text short; text that might clip wraps or truncates with an ellipsis and can be read in full somewhere.
- **The hairline between rows starts at the text**, not under the row's photo or icon (Mail, Contacts, Settings), and runs
  to the card's right edge; none under the last row (Brooks 2026-12-10, `docs/agents/apple-way.md` part 6).
- An info (i) button only reveals more about the row; never an A-Z index beside rows that end in controls.
- **Swipe actions on rows need a visible twin** (an Edit/Select mode, a ⋯ menu, the context menu): swipe is the
  shortcut, never the only way to delete or archive.
- **Mac**: sortable column headings when sorting helps, resizable columns, a hierarchy as an outline (disclosure
  triangles), and the row's context menu on right click.

## 26. Drag and drop

- **Support it where people will try it**: reordering lists and boards, moving items between columns, dropping
  photos and files from the Finder or the Photos app into an upload area, dragging an image out.
- **Feedback the whole way**: a translucent drag image as soon as the pointer has moved about 3 pt, kept until the
  drop; a destination highlights **only while the item is over it and only if it accepts it** (else nothing, or a
  not-allowed sign); with several destinations, one at a time is highlighted.
- **A failed or invalid drop shows it**: the item flies back to where it came from (or fades out).
- **Scroll the destination automatically** when the item nears its edge.
- **After the drop**, the item stays selected where it landed; long transfers show progress and a placeholder at
  the drop point.
- **Within one container a drop moves, between containers it copies**; Option held while dropping forces a copy.
- **Always an alternative** (HIG; WCAG 2.5.7 Dragging Movements, AA): a Move to... menu, arrow buttons or keyboard
  (space to pick up, arrows to move, space to drop, Esc to cancel) does the same as the drag. And Undo for a drop.
- Web: Pointer Events with capture (section 2) for in-app dragging on touch; HTML5 `dragstart`/`dragover`/`drop`
  for files from outside (it does not fire for touch). Grab offset respected, 1:1 tracking, spring back on cancel.

## 27. Gestures

- **Every gesture has a visible alternative** (HIG Accessibility, Gestures): swipe to dismiss also has a button,
  long press also has a ⋯ menu, pinch also has + and -.
- Use gestures for what people expect: tap activates, swipe reveals actions or dismisses, drag moves, long press
  reveals more, double tap zooms. Never redefine them (and never undo by three-finger swipe or shake yourself).
- **Never fight the system's edge gestures**: the left-edge swipe is Back, the bottom edge is the home indicator,
  the top is Notification Centre and Control Centre. Keep custom horizontal swipes away from the screen edges.
- Custom gestures only when they are discoverable, easy, distinct, and never the only way to do something important.
- Show when a gesture is not available (the row does not move) rather than silently ignoring it.

## 28. Haptics on the web

- **iOS Safari has no Vibration API**: `navigator.vibrate` is unsupported on every iOS version through 27.2
  (caniuse, 2026-10-26), so a `navigator.vibrate()` call does nothing on an iPhone. It works only on Android.
- **The one way to the iPhone's real haptic from a web page**: a native `<input type="checkbox" switch>` plays the
  system haptic when a tap toggles it (Safari on a recent iOS). The `ios-haptics` npm package wraps that trick
  (a transparent label over the element, wired to a hidden switch). It needs a real tap; whether it fires after a
  timer (a long press) is not documented, so try it on a real iPhone before relying on it.
- Use haptics the way the system does: **selection** while a value changes (picker ticks), **impact** when
  something snaps into place, **notification** for an outcome (success, warning, error). Never one pattern for two
  meanings, short and rare (the best haptic is one people only miss when it is gone), always with visible feedback
  on the same frame (section 13), never the only feedback.

## 29. Feedback, loading, progress and undo

- **Feedback matches its weight**: status passively near the thing it describes; a warning about real data loss
  interrupts; success is only announced for important actions (people expect success and only need to know about
  failure). When something cannot be done, say why and what to do.
- **Never warn when loss is the expected result** (deleting what you chose to delete); warn when loss is unexpected
  and cannot be undone.
- **Show something at once**: the page's frame and placeholders (skeletons) while data loads, never a blank page.
  Let people do other things while something loads.
- **Progress**: determinate (a bar or ring with real progress) when the length is known, an indeterminate spinner
  when not, always moving, always in the same place; a description if it helps ("Uploading 3 of 12 photos");
  a way to stop a long task, with a warning if stopping costs something.
- **Nothing important disappears on a timer**: a message people need to read or act on stays until dismissed
  (HIG Accessibility "minimize time-boxed elements"; WCAG 2.2.1). A short "Saved" may fade.
- **Undo instead of asking**: for a common destructive action, do it and offer Undo (a bar that says what is undone:
  "Photo deleted. Undo"), keep several steps of undo, and show the result of an undo where people can see it. On the
  Mac, Cmd-Z and Shift-Cmd-Z undo and redo.
- Live regions: status and errors are announced to VoiceOver (`role="status"`, `aria-live="polite"`; errors
  `role="alert"`).

## 30. Accessibility, in full

- **Text size**: iPhone default text is 17 pt, the minimum 11 pt; Mac default 13 pt, minimum 10 pt. Thin weights
  need larger sizes. People must be able to enlarge text to 200% (WCAG 1.4.4): sizes in `rem`, layouts that reflow,
  no fixed heights that cut text off.
- **Contrast**: 4.5:1 for text up to 17 pt, 3:1 for 18 pt and larger or bold, 3:1 for icons and control edges
  (WCAG 1.4.11), checked in light **and** dark.
- **Never colour alone** for state or meaning: add an icon, a word or a shape (red-green and blue-orange are the
  pairs people cannot tell apart).
- **System settings the web can read**: `prefers-contrast: more` (Increase Contrast): solid backgrounds, stronger
  text colour, visible borders on controls; plus `prefers-color-scheme` (section 33). Reduce Motion and Reduce
  Transparency are deliberately not followed (section 14).
- **VoiceOver**: every control has a name (`aria-label` for an icon), a role and a state (`aria-pressed`,
  `aria-expanded`, `aria-checked`, `aria-current="page"`); images have `alt` (decorative ones `alt=""`); headings
  in order; one `main` landmark; reading order matches the visual order.
- **Voice Control**: the accessible name starts with the visible word (WCAG 2.5.3), so "tap Send" works.
- **Full Keyboard Access / keyboard**: everything works with Tab, Shift-Tab, Space, Return, arrows and Esc; a
  visible focus ring (`:focus-visible`) on everything focusable; no focus trap outside dialogs.
- **No time limits, no auto-dismiss** for anything people must read; autoplaying video or audio has a visible
  pause; nothing flashes more than three times a second.
- **Gesture alternatives** (section 27) and **drag alternatives** (section 26).
- Test it: VoiceOver on the iPhone (triple-click side button shortcut) and on the Mac (Cmd-F5), Safari's
  Accessibility Inspector, and axe in the browser.

## 31. The Mac: pointer and keyboard

- **Hover is a hint, never the only way**: a control that appears on hover is also reachable by keyboard and on
  touch. Hover states on everything clickable.
- **The right pointer** (`cursor`): `pointer` for links, the default arrow for buttons in the native Mac style
  (either way, one rule for the whole app), `text` for text, `grab`/`grabbing` while something can be or is being
  dragged, `not-allowed` where a drop cannot land, `col-resize`/`row-resize` on a divider.
- **Right click opens the context menu** of what is under the pointer (the same menu as the long press on a phone).
- **Standard shortcuts keep their meaning**: Cmd-F find, Cmd-Z/Shift-Cmd-Z undo/redo, Cmd-, settings, Cmd-N new,
  Cmd-S save, Cmd-A select all, Esc cancel/close, Return the primary button, Cmd-. cancel. Never take over a
  browser's own (Cmd-W, Cmd-T, Cmd-L, Cmd-R, Cmd-Q). Custom shortcuts only for the most frequent commands, Command
  as the main modifier, Shift as the second, Option rarely, Control never.
- **Tooltips** on icon-only buttons after a short hover.
- **Nothing critical at the bottom of a window** or a sidebar; toolbars and sidebars carry the controls.
- Sidebars: at most two levels; can be hidden; content can run underneath.

## 32. Navigation: tab bars, toolbars, search

- **A tab bar is for navigation, never for actions**, always visible in the sections it serves, every tab labelled,
  no tab ever disabled or hidden (an empty section says so on its page), about five tabs at most on a phone.
- **Badges only for a real count of unread or new things**, kept up to date, never the only place information lives.
- **Toolbar**: a short title that names the view (never the app's name), the few most important actions,
  Back and Close in their standard places, symbols without borders, a ⋯ More menu for the rest.
- **Search**: placeholder text says what can be searched; results start as people type; suggestions and a scope
  filter when they help; on a phone at the bottom when there is room; on iPad/Mac trailing in the toolbar or at the
  top of the sidebar; focus the field at once when people open a page that exists to search.

## 33. Dark mode and colour

- Follow the system's light/dark setting; an app-specific appearance switch is the exception, not the rule.
- Check contrast in **both** modes; dark backgrounds are dimmer, foregrounds brighter; a layer above another in dark
  uses the *elevated* (lighter) background to keep depth.
- Soften pure white backgrounds in light mode where large areas would glare; full-colour images and icons are
  checked on both.
- Colour communicates consistently: the accent means "you can act", red means destructive or error, green success.
  Never the same colour for a button label and the content behind it.

## 34. Writing, permissions and launch

- **Every screen has one purpose**; labels are action-oriented and consistent throughout a flow; the same thing has
  the same name everywhere.
- **An empty screen says what to do next** (and offers the button to do it). **Error messages** say what happened
  and how to fix it, in plain words, never a code alone, never blame.
- **Point to a setting with a direct link**, not directions to find it.
- **Permissions** (notifications, camera, location) are asked at the moment they are needed, with a sentence on
  why, never at launch; only what is needed. Notifications: one per event, never a reminder to open the app, never
  sensitive details on the lock screen, actions that do something (not "Open").
- **Launch fast and restore where people were**; no splash screen that advertises; onboarding short, optional,
  teaching by doing; ask for ratings or payment only after people have used the app.

# Part 3: everything else Apple asks, translated for the web

Read 2026-10-27 from the HIG (layout, typography, color, materials, icons, SF Symbols, app icons, images, scroll
views, split views, page controls, sliders, steppers, labels, notifications, onboarding, offering help, privacy,
charts, inclusion, right to left, windows, activity views, designing for iOS/iPadOS/macOS) and WebKit's "Web Push
for Web Apps on iOS and iPadOS" (2023). Native-only details (Xcode, SwiftUI APIs, tvOS, watchOS, visionOS) are left
out: this skill builds web apps that should feel native.

**No Swift for now (Brooks, 2026-10-27).** Never write Swift, SwiftUI or UIKit code and never start an Xcode
project: the Brooks app and website are web, built with Next.js and Framer. A native App Store app stays possible
later. When Brooks asks for one, add a Swift/SwiftUI part to this skill first. Until then, every rule here is
applied in HTML, CSS and JavaScript.

## 35. Layout and adaptivity

- **Most important top and leading**, aligned edges, indentation for hierarchy, related things grouped by space,
  a container or a separator. **Progressive disclosure**: show the common path, put the rest one level deeper
  (disclosure, menu, a next page).
- **Controls float above content, content runs underneath**: toolbars and tab bars on glass with a scroll edge
  effect instead of a solid strip; full-screen backgrounds extend under the bars.
- **Size classes, not devices**: decide layout on the space you actually have (web: container queries and
  `DESKTOP_MEDIA`), never on "is this an iPhone" or orientation. **Same functions at every size**; only how much is
  visible changes (a tab bar may become a sidebar when wide).
- **Respect safe areas** (notch, Dynamic Island, home indicator, rounded corners): web `viewport-fit=cover` plus
  `env(safe-area-inset-*)` padding; never put a control under the home indicator.
- **Ready for big text**: layouts that stack instead of truncating when text grows; test the smallest and the
  largest layout first.
- **Concentric corners** (Apple iOS 26, SwiftUI `ConcentricRectangle`; Brooks 2026-12-03): a rounded thing inside a
  rounded thing has inner radius = outer radius minus the gap between them, so the gap looks equal all round.
  Use `innerRadius(outer, gap)` or the `concentric` class (`src/app/ui/concentric.ts`, `tokens.css`) instead of a
  guessed `rounded-*`. Pills, circles and a box flush against a clipping parent are exempt. Live check:
  `style-audit.mjs` rule `concentric` (look, tolerance 2.5 px). A fix to a shared piece goes in the piece.
- **Mac**: nothing critical at the bottom of a window; nothing behind the camera housing at the top edge.

## 36. Typography in Apple's numbers

iOS text styles at the default size (Large), points, weight and leading:

| Style | Size | Leading | Weight |
| --- | --- | --- | --- |
| Large Title | 34 | 41 | Regular (emphasized Bold) |
| Title 1 | 28 | 34 | Regular |
| Title 2 | 22 | 28 | Regular |
| Title 3 | 20 | 25 | Regular |
| Headline | 17 | 22 | Semibold |
| Body | 17 | 22 | Regular |
| Callout | 16 | 21 | Regular |
| Subhead | 15 | 20 | Regular |
| Footnote | 13 | 18 | Regular |
| Caption 1 | 12 | 16 | Regular |
| Caption 2 | 11 | 13 | Regular |

macOS: Large Title 26/32, Title 1 22/26, Title 2 17/22, Title 3 15/20, Headline 13/16 Bold, Body 13/16, Callout
12/15, Subheadline 11/14, Footnote and Captions 10/13. macOS has no Dynamic Type.

- **SF Pro tracking** (iOS and Mac, points): 11 pt +0.06, 12 pt 0, 13 pt -0.08, 15 pt -0.23, 17 pt -0.43,
  20 pt -0.45, 22 pt -0.26, 24 pt +0.07, 28 pt +0.38, 34 pt +0.40, 48 pt +0.35, 80 pt and up 0.
- **Avoid Ultralight, Thin and Light** for UI text; Regular, Medium, Semibold, Bold.
- **Few typefaces**; hierarchy from weight, size and colour; keep the hierarchy when text grows.
- **Dynamic Type at its largest** (AX5 Body is 53 pt): show as much as at the largest standard size, truncate as
  little as possible, stack side-by-side items, grow meaningful icons with the text. On the web, sizes in `rem`
  and layouts that reflow; Safari's `font: -apple-system-body` (and `-apple-system-headline` etc.) follows the
  iPhone's text size setting.
- System fonts on the web: `font-family: system-ui, -apple-system, sans-serif` gives SF on Apple devices; never
  ship the SF font files yourself (Apple's licence limits them to Apple platforms).

## 37. The colour system

- **One colour, one meaning**, everywhere. Never colour alone for meaning (section 30).
- **Every colour works in light, dark and increased contrast**; test in sunlight and on several screens.
- **Semantic colours, not hard-coded values**: think in roles (label, secondary label, tertiary label, quaternary
  label, placeholder, separator, link; background, secondary background, tertiary background; grouped variants)
  and define each role once as a token with a light, dark and increased-contrast value.
  - Primary background for the view, secondary to group inside it, tertiary to group inside that.
  - Labels: primary for content, secondary for supporting text, tertiary/quaternary for the least important.
- **Never redefine a system meaning**: blue acts, red destroys or warns, green succeeds.
- **Colour on glass sparingly**: glass takes its colour from what is behind it; colour belongs on the one primary
  action or a status, and labels on a colourful background stay neutral.
- **Images carry a colour profile** (sRGB or Display P3); wide colour where the screen supports it (`color(display-p3 ...)`).
- Mac: people choose their own accent colour; with "multicolor" the app's accent shows.

## 38. Liquid Glass and materials

- **Glass is a functional layer only** (tab bars, toolbars, sidebars, popovers, floating buttons) that floats
  above content. **Never glass in the content layer** (cards, rows, photos), and use it sparingly.
- **Regular glass** blurs and adjusts luminosity so text stays readable; **clear glass** only over visually rich
  backgrounds (photos, video), with a **35% dark dimming layer** behind it when the content is bright.
- **Standard materials** (ultra-thin, thin, regular, thick) for structure inside the content: thicker for text
  and fine detail, thinner to keep a sense of what is behind. On a material, use the vibrant label and fill
  colours, not flat greys.
- Web: glass = `backdrop-filter: blur() saturate()` over a semi-transparent fill with a bright top edge (section
  12); a scroll edge effect = a mask or gradient fade where content meets floating chrome, one per view, only
  where something floats over the content.

## 39. Icons and SF Symbols

- **Interface icons are simple, recognisable, one consistent style** across the app; match the icon's weight to
  the text beside it; nudge for optical centring when the shape is lopsided.
- **Outline in lists, toolbars and next to text; filled in tab bars, swipe actions and for a selected state.**
  A selected variant only when needed.
- **Text inside an icon only when essential**; never replicas of Apple hardware.
- **Every icon has alternative text** (or is hidden when a word beside it already says it).
- **Standard icons for standard actions** (share = square with arrow, trash, plus, magnifying glass, ellipsis).
- SF Symbols (nine weights matching SF, three scales, rendering modes monochrome/hierarchical/palette/multicolor,
  animations bounce/pulse/replace/wiggle...) are licensed for apps on Apple platforms; for a web app, use our own
  icon set (`(app)/icons.tsx`) drawn in the same spirit, vector (SVG), same stroke weights.
- Animate a symbol only with a purpose (a state change, a confirmation), in the app's tone, never constantly.

## 40. App icon (the Home Screen icon of a web app)

- **Simple**: filled, overlapping shapes; no text unless it is the brand; illustration over photo; no UI elements
  in the icon; one design across platforms.
- Let the system add shine and blur; do not bake effects in.
- iOS also shows icons dark, clear and tinted; keep the icon recognisable when it is reduced to one colour.
- Web: provide `apple-touch-icon` (180x180 PNG) and manifest icons; if both exist, iOS uses `apple-touch-icon`.

## 41. Images

- **Sharp on every screen**: @2x and @3x for bitmaps (web: `srcset`/`sizes`), vector for icons.
- Colour profile on every image; test on real devices.
- (Brooks rule) photos are never cropped or squashed in UI: keep the ratio.

## 42. Scrolling, paging and split views

- **Make it obvious that something scrolls** (a row cut off at the edge, an indicator); never a scroll view inside
  another that scrolls the same way.
- **Page by page** only for content that is naturally pages; then show a page control (dots) **centred at the
  bottom**, not too many dots, tappable and scrubbable (drag along them), no page animation while scrubbing.
- **Scroll automatically only as far as needed** to show what people are working on (the field they type in, the
  selection), so they keep their place.
- **Split view** (sidebar | list | detail) in wide spaces only: the current selection stays highlighted in every
  pane that leads to the detail; sensible minimum and maximum pane widths; a pane can be hidden and shown again in
  more than one way (button, shortcut, swipe); thin dividers; drag and drop between panes where it makes sense.

## 43. Sliders, steppers, labels

- **Slider** for a value in a range, in the familiar direction (minimum leading, maximum trailing), with live
  feedback; add a text field (and stepper) when exact values matter; never a slider for audio volume on iPhone.
- **Stepper** only next to a visible value; with a text field when big jumps are likely; Mac: Shift-click jumps.
- **Labels**: system font, label colours for importance (primary, secondary, tertiary), and **useful text is
  selectable** (an order number, a VIN, an address).

## 44. Notifications and badges

- **One notification per event, concise, useful**; never a repeat for the same thing, never "open the app to do X",
  never marketing without an explicit opt-in, never sensitive details (they show on the Lock Screen). Errors are
  alerts in the app, not notifications.
- **Title** short; body plain; a generic text for when previews are off; no app name or icon in the text.
- **Up to four actions**, each doing something real and preferably nondestructive, each with a simple icon;
  never an action that only opens the app.
- **Urgency honest**: passive, active (default), time sensitive (only when it matters right now, never marketing),
  critical (needs Apple's entitlement). People manage notification settings inside the app too.
- **Badge = the number of unread things**, kept current, never the only place information lives, never a fake
  badge drawn in the UI.
- Web (iOS/iPadOS 16.4 and later): Web Push works **only for a web app added to the Home Screen** (manifest with
  `display: standalone` or `fullscreen`), and permission may be requested **only in direct response to a tap**
  (a "Turn on notifications" button), never on load. The Badging API (`navigator.setAppBadge(n)`,
  `clearAppBadge()`) sets the Home Screen badge once notifications are allowed. Notifications follow Focus; the
  manifest `id` keeps Focus settings in sync across devices.

## 45. Onboarding, help and tips

- **Teach by doing**; context tips at the moment a feature is met instead of one long tour; any tutorial optional.
- No licences, big downloads or nonessential setup before people can start; ask for ratings or payment only after
  they have used the app.
- **Tips**: short, actionable, for simple features, shown only to people who have not used the feature yet;
  include the feature's icon (filled) unless the tip points at that very icon.
- **Tooltips (Mac)**: say what the control does, not its name; brief; sentence case.
- Help never explains standard controls.

## 46. Privacy and permission requests

- Ask only for what is needed, at the moment it is needed, never at launch unless the app cannot work without it.
- **The purpose sentence says exactly why**: "Brooks uses your location to show sunrise and sunset at the shoot
  spot" is good; "Location is needed for a better experience" and "Turn on location" are not.
- A screen before the system prompt has **one button** that clearly opens the system prompt, nothing else.
- Process on the device where possible; never passwords in plain text; no home-made authentication schemes; never
  assume who is signed in.

## 47. Charts

- **Say the point first**: a title or summary line with the main message ("Sales up 12% since June") before the
  chart.
- **Mark by question**: bars to compare categories or parts of a whole, lines for change over time, points for
  individual values; combine only when it adds clarity.
- **Axes**: fixed range when the scale has meaning (0-100%), dynamic when values vary widely; a lower bound that
  matches the mark (bars start at 0); familiar tick steps (0, 25, 50...).
- **Accessible**: a label per important mark ("June: 4 cars sold") that describes the data, not the look; never
  colour alone; separation between adjacent colour areas; interaction may add detail but never hides essentials.
- On a phone, give the plot the full width.

## 48. Inclusion, language and right to left

- **Plain, welcoming language**: define jargon or avoid it, no colloquialisms, careful with humour, people-first
  when writing about disability, no assumptions about gender, family or experiences (a security question like
  "your first car" excludes people).
- **Right to left** (Arabic, Hebrew): flip layouts, progress and navigation controls and icons that show reading
  or motion direction; never flip photos, logos, universal signs, clocks or the digits inside a number. Web:
  `dir="auto"` and logical CSS properties (`margin-inline-start`, `inset-inline-end`).
- Dates, times, numbers and money always in the person's locale (section 23).

## 49. What each Apple device asks for

- **iPhone**: one hand, thumb reach at the bottom; few controls on screen, details one tap away; adapts to Dark
  Mode and text size; uses what the device already knows instead of asking people to type.
- **iPad**: use the large screen for content, fewer modal screens and full-screen jumps, sidebar in wide space,
  keyboard, trackpad and Pencil all work, every window width works (Split View, Stage Manager).
- **Mac**: more content in fewer levels, less modality, comfortable density; resizable windows (and full screen
  where it helps); every command reachable from the menu or a shortcut; precise pointer selections; nothing
  critical at a window's bottom.
- **Share**: use the system share sheet (web: `navigator.share()` from a Share button) and do not rebuild actions
  it already offers (Copy, Print, Messages).

## 50. A web app that feels like an iPhone app

- **Home Screen web app**: a manifest with `display: standalone`, `name`, `short_name`, `start_url`, `id`,
  icons, `theme_color`/`background_color`; `apple-touch-icon` in the head. Then it opens without Safari's bars
  and can use Web Push and badges (section 44).
- **Edges**: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` and
  `env(safe-area-inset-top|bottom|left|right)` on bars and the first and last content; heights with `dvh`, never
  `100vh` (the toolbar changes it).
- **Detect it** with `@media (display-mode: standalone)` to hide "Add to Home Screen" hints and browser-only UI.
- **Feels native**: press states on pointer-down (section 1), no 300 ms delay (`touch-action: manipulation`),
  no accidental text selection on controls (`user-select: none` on buttons only, never on content), no grey tap
  flash (`-webkit-tap-highlight-color: transparent` plus our own press state), momentum scrolling inside panes,
  `overscroll-behavior: contain` on sheets so the page behind does not move.
- **Restore where people were** after the app is closed or the phone is locked (state in the URL, scroll memory).
- **Offline and slow**: show the page frame at once, keep what people typed, say clearly when there is no network.

## Quick Reference

| Need | Technique | Concrete value |
| --- | --- | --- |
| Hit target (touch) | 44x44 pt press, visible may be smaller | `::after` inset, WCAG 2.5.8 floor 24px |
| Hit target (Mac pointer) | 28x28 default | 20x20 minimum |
| Spacing between controls | ~12 pt with bezel, ~24 pt bare | |
| Prominent buttons | one or two per view | never the destructive one |
| Sheet buttons | Cancel left, Done right | never Done alone |
| Destructive common action | do it + Undo | no alert |
| Form field | visible label + right keyboard | `type`, `inputmode`, `autocomplete`, 16px text |
| Drag | alternative via menu/keyboard | WCAG 2.5.7 |
| Haptic on iPhone web | no `navigator.vibrate` on iOS | native `<input type=checkbox switch>` |
| Text size | iPhone 17 pt default, 11 pt minimum | Mac 13 / 10 |
| Contrast | 4.5:1 text, 3:1 large/bold/icons | light and dark |
| System settings | increased contrast only | `@media (prefers-contrast: more)` |


## Brooks: where this applies (website AND app)

Use this skill for brooks-motors.com (Framer) and for the Brooks app (Next.js). In the app, the repo's own rules still win: AGENTS.md, `src/app/ui/README.md` and the tokens in `src/app/ui/tokens.css` (one measure lives once; never hand-built copies). This skill says HOW it should feel; the design system says WHAT the pieces are. Where they overlap, extend the shared piece, never add a variant.

Goal: fewer variations and no odd one-off pieces. Before finishing any UI work:

- Count the distinct font sizes, spacings, radii and button styles on the page; fold near-duplicates into the set that already exists.
- Check the top bar: content scrolls under it with a soft blur fade, never colliding with the round buttons.
- Press feedback on pointer-down for every button; popups and sheets enter and leave along the same path, from the button that opened them.
- Check increased contrast (never add reduce-motion or reduce-transparency rules: Brooks's choice).
- Every pressable thing reaches 44x44 on the phone, has a press state, a name for VoiceOver and a focus ring.
- Every gesture (swipe, hold, drag) has a visible twin; nothing important exists only in a hover or a context menu.
- Forms: visible labels, the right keyboard and AutoFill, errors next to the field, nothing typed is lost.
- No alert for something Undo could fix; no message people need disappears on a timer.
- Look at your own screenshots (phone 390x844 and Mac) before saying it is done. Website: publish in Framer only when finished and checked; big changes need Brooks's yes first.

## Brooks: lessons from the live check (27 Oct 2026)

A full check of the live app (300 pages, iPhone and Mac, light and dark, axe-core 4.12) found these traps. Check
them on every change; the fixes below are the proposals Brooks was shown, not yet built unless the code says so.

- **Accent blue as small text fails on our greys**: #0071e3 on #f6f6f6 is 4.34:1, on the Mac grey #ececec 3.97:1.
  Small blue text and links need #0066cc (apple.com's link colour, 5.15:1 / 4.71:1). Buttons keep #0071e3.
- **Dark mode buttons**: white on #0a84ff is 3.64:1 (Apple does it too, WCAG fails). A #0071e3 fill gives 4.7:1.
  Small blue text on dark: #409cff (5.1:1). Indigo #5e5ce6 as text on dark is 2.6-3.4:1; use #7d7aff (4.9:1).
- **Grey and status text**: #9e9ea0 is 2.2-2.6:1; use #6e6e73 (4.69:1 on #f6f6f6). Green and red text through
  `text-success` / `text-warning`, never a bright fill colour as text.
- **A hand-picked light tint breaks in dark mode** (white text on #fffbeb, 1.03:1): every coloured box takes
  tokens that have a dark value.
- **Picked item in a sidebar**: blue text on light blue is 3.3:1; picked is white on blue (`PICKED_ROW`).
- **Text must stay inside 390 px**: a wide card or table can push text off the phone's edge without the page
  scrolling sideways (`overflow-x` hides it). Long words break; tables scroll inside their own box.
- **Hover-only controls are missing on iPhone and for the keyboard**: under `@media (hover: none)` and on
  `:focus-within` they are always visible.
- **The press state is for links too**: a row that is an `<a>` gets the same pressed look as a button.
- **Placeholder is not a label**: every field, file input and select has a (visually hidden) label; every
  icon-only or photo button has a name.
- **One h1 per page** (visually hidden when the title already sits in the bar); a sideways strip that scrolls is
  reachable with Tab.
- **Measure, don't trust the look**: run axe and a 44x44 hit check as the test owner, in light AND dark, on the
  phone AND the Mac, before calling UI done.

## 51. The pages that were missing here (2026-11-19)

Brooks asked whether the whole guide was read. On 2026-11-19 it was: 102 of the guide's 149 pages, 1,433 rules; the
other 47 are for Vision Pro, Apple Watch, Apple TV, CarPlay, games and Apple hardware. Which page lives where with
us, what checks it, how to use the guide at each moment and where we differ on purpose: `docs/agents/apple-way.md`.
`node scripts/apple/hig-rules.mjs --print <page>` shows a page's rules as Apple writes them today. These pages were
missing from this file; the lines are Apple's own lead sentences.

- **Branding.** "Ensure branding always defers to content." "Resist the temptation to display your logo throughout
  your app." "Apply your app's accent color judiciously." "Express your brand with familiar components." "Avoid
  using a launch screen as a branding opportunity."
- **Collections** (a grid of photos or cards). "Use the standard row or grid layout whenever possible." "Consider
  using a table instead of a collection for text." "Use caution when making dynamic layout changes."
- **Pop-up button** (pick one of a flat list). "Use a pop-up button to present a flat list of mutually exclusive
  options or states." "Provide a useful default selection." "Give people a way to predict a pop-up button's options
  without opening it."
- **Pull-down button** (a menu of actions). "Use a pull-down button to present commands or items that are directly
  related to the button's action." "Avoid putting all of a view's actions in one pull-down button." "Let people know
  when a pull-down button's menu item is destructive, and ask them to confirm their intent."
- **Edit menu** (copy, paste, select). "Prefer the system-provided edit menu." "When it makes sense, let people
  select and copy noneditable text." "In general, avoid implementing other controls that perform the same functions
  as edit menu items."
- **Tab view** (Mac, panes inside a window). "Use a tab view to present closely related areas of content." "Avoid
  providing more than six tabs in a tab view." "Avoid using a pop-up button to switch between tabs."
- **Right to left.** Not needed while the app has no RTL language. When it gets one: flip controls that navigate or
  show progress, never flip photos or numerals.

## 52. The guide gives rules, not sizes: measure Apple's own screens

The guide rarely names a corner, a row height or a line weight. Those come from Apple's own apps. Ask Brooks or Tom
for a screenshot of the matching Apple screen (an iPhone screenshot is 3 pixels a point) and measure it; a bar
without words is not the reference for a bar with words. Measured so far, on Brooks's own screenshots:

| Piece | Apple | Where |
| --- | --- | --- |
| Top bar button | 44pt round, sign about 20pt on screen | Mail, Music |
| Back chevron | 11 x 18.7pt | Mail |
| Tab bar with words | 62pt tall, sign 22 to 24pt | Music |
| Bar without words (search) | 48pt tall | Mail |
| Regular glass on black | fill about rgb(44 44 46), 1px top rim about 25% white | Mail, dark |
| List row with a three-line preview | 115pt tall, avatar 44pt | Mail |

Not measured yet (2026-11-19): corners of cards and buttons, filter and choice buttons, the Messages list. Our own
app had 8 card corners, 7 button corners and 15 filter-button looks on that day; each gets one size in the kit and
a check, in that order.

## 53. Rules the full read added (2026-11-19)

Found when every page was read rule by rule; none of these was written here before. In our words.

- **Action sheet.** At most four buttons with Cancel counted; it never scrolls. More choices is a menu or a page.
- **Menus.** A hold menu hides what cannot be done now; a Mac menu dims it. Submenus one level deep.
- **Popover.** One at a time, never for a warning, never another view on top of it.
- **Segments.** About five on an iPhone, five to seven on a Mac; all the same width; words or signs, not both; nouns.
- **Switch.** A switch belongs in a list row. Outside a list it is a button that stays pressed.
- **Search.** One place to search everything; start with the widest scope and show which scope is on.
- **Scrolling.** Never a scroll area inside another one that scrolls the same way.
- **Lists.** The (i) button only shows more about its row. No A-Z index beside rows that end in a control.
- **Tab bar.** Places, never actions; a tab is never hidden or dimmed, an empty place explains itself.
- **Top bar.** The title names the page, never the app.
- **Busy.** A spinner has no label and stays in one place; a bar when the end is known; never switch between them.
- **Start.** Open where she left; the first picture is the page's own skeleton, never a logo or an advert.
- **Account.** Ask to sign in as late as possible; deleting the account starts inside the app; a passkey beats a password.
- **Settings.** As few as possible; never our own copy of a system setting (no light/dark switch of our own).
- **Notifications.** Not twice about the same thing; nothing private in the text; a badge only counts unread.
- **Video.** Always its own shape, never stretched or cropped to fill.
- **Words.** "Favourites", not "My favourites" or "Your favourites"; never "we" for the app; "tap" on a phone, "click" on a Mac.
- **Claude in the app** (Apple's generative AI page). She stays in control: a result can be changed or taken back,
  nothing that cannot be undone happens without her yes, and waiting shows what is happening. Apple also says to tell
  where AI is used; for answers to customers Brooks decided otherwise (`docs/agents/apple-way.md`, part 3).

## 54. Copy & anti-AI-tells (2026-12-15)

- **Identieke knop- en toast-naam:** gebruik hetzelfde werkwoord door de hele flow (*"Publiceer"* → toast *"Gepubliceerd"*, niet *"Versturen"* → *"Opgeslagen"*).
- **Geen AI-sjabloon-chrome:** geen loze ALL-CAPS eyebrow labels boven elke kop, geen enkel schuin/gekleurd accentwoord in een titel, en geen nummering (`01 / 02`) als iets geen echte volgorde is.
- **Fouten en lege schermen geven richting:** geen excuses (*"Sorry, er ging iets mis"*), maar concreet wat er misging en wat nu werkt; een leeg scherm nodigt uit tot één actie.
