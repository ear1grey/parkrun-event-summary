# Lessons

Mistakes this project has made once, written down so they are not made again. Read the headings before changing a card, the toolbar, the roster or settings.

Add an entry whenever you fix a bug, newest at the top of its section, in this shape:

> **Symptom**: what someone saw. **Cause**: why, once checked. **Fix**: what changed. **Guard**: the test that catches a repeat, or why there isn't one.

Write the guard first and watch it fail. If you only suspect the cause, say so and don't call it the cause.

## Keyboard and focus

### Changing a roster option threw the keyboard user off the page
**Symptom**: after picking a date, Tab started again from the top of the document. **Cause**: every change rebuilt the controls, deleting the one in use. **Fix**: `createControls` runs once; later changes call `sync()`. **Guard**: "keeps focus on the control being changed".

### Focus vanished when a form or card replaced itself
**Symptom**: picking yourself in Find me, forgetting, or saving in settings left focus on `body`. **Cause**: the focused element was removed or hidden. **Fix**: whatever removes it moves focus to its replacement, but only after a user action, never on page load. **Guard**: the Find me and settings focus tests.

### The roster overlay looked like a dialog but wasn't one
**Symptom**: Tab went to the parkrun page hidden behind it. **Cause**: it was a plain `div`. **Fix**: dialog role and label, `inert` on everything else, focus in on open and back on close. **Guard**: "is a modal dialog that takes focus and gives it back".

## Screen readers

### An error described a field nobody had filled in
**Symptom**: none reported; found in review. The home and club boxes carried their error as a description from page load. **Cause**: `aria-describedby` still uses the text of a `hidden` element. **Fix**: `setError` links the error only while it shows. Hints stay linked. **Guard**: "ties the %s error to its field".

### A year with no age grade was read out as 0.0%
**Symptom**: the numbers table and the alt text gave a figure that parkrun never did. **Cause**: `?? 0`, there so the chart had a number to draw, also reached the words. **Fix**: keep `null` until the bar is drawn, and write "none". **Guard**: "says none in the numbers and alt text, never 0.0%".

### Charts said nothing
**Symptom**: a screen reader skipped every chart, and exact values needed a mouse. **Cause**: a `canvas` has no content of its own. **Fix**: `figure()` in `charts.js` takes `describe` and `numbers`; the toolbar turns `numbers` into tables. **Guard**: "describes every chart and offers its numbers outside the card".

### "Copied!" was only visible
**Symptom**: no announcement, and failures gave no next step. **Cause**: only the button's text changed. **Fix**: one `role="status"` per toolbar, present from the start and filled later. A region added along with its text is often missed. **Guard**: "announces success, and says what to do after a failure".

### Pickers were named only by a tooltip
**Symptom**: nobody could tell what "Dynamic" set. **Cause**: `title` in place of a label. **Fix**: wrap controls in `PES.labelled()`. **Guard**: "names every picker visibly".

## Forms

### "Testville junior parkrun" saved an address that doesn't exist
**Symptom**: the home links went to `testvillejunior`. **Cause**: `parseHome` only knew "juniors", but people say "junior parkrun". **Fix**: accept both. **Guard**: the `parseHome` tests.

### The home parkrun box refused a parkrun's name
**Symptom**: typing "portsmouthlakeside" gave an error, and only an address was accepted. **Cause**: the box used `parseEventUrl`, which needs a parkrun site to know the country. **Fix**: `PES.parseHome` takes a name as a UK parkrun, and the saved address is shown so a wrong guess can be seen. `parseEventUrl` stays strict, as it also reads the open tab. **Guard**: the `parseHome` tests and "takes a home parkrun by name and shows the address it assumed".

## Layout, colour and print

### All weeks printed a blank second page
**Symptom**: a spare sheet after the landscape grid. **Cause**: an on-screen `min-height` of 210mm inside a printable height of 190mm. **Fix**: no minimum when printing. **Guard**: "lets the all-weeks grid print on one sheet". It checks the rule, not the paper, so print to PDF after changing roster styles.

### The roster was cut off when zoomed in
**Symptom**: at 320px wide, the left of the sheet could not be scrolled to. **Cause**: `align-items: center` pushes oversized content past the left edge. **Fix**: `margin-inline: auto` on the children. **Guard**: none, as jsdom has no layout. Check it at 320px.

### Surnames printed as pale grey
**Symptom**: names were hard to read on paper. **Cause**: brand orange is 2:1 on white. **Fix**: bold black. Orange is for dark backgrounds only. **Guard**: "prints surnames in black".

### Chip and field colours were too faint
**Symptom**: the 250 club chip was 3.49:1 and settings fields were 1.31:1. **Cause**: colours picked by eye, and `opacity` lowering contrast unnoticed. **Fix**: 4.5:1 for text, 3:1 for control borders, no `opacity` on text. **Guard**: the palette tests.

## Copied images

### Anything extra inside a card can spoil the image
**Symptom**: none shipped; found while adding the chart tables. **Cause**: html2canvas leaves `data-html2canvas-ignore` elements out of its clone, while `inlineComputedStyles` matches nodes by position, so every later node would get the wrong styles. Visually hidden text would be drawn instead. **Fix**: extras go in the toolbar, never the card. **Guard**: the chart test checks the tables sit outside the card.

### Images came out unstyled
**Symptom**: no purple background, black text, one narrow column. **Cause**: html2canvas renders a detached copy that the extension's styles don't reach. **Fix**: `inlineComputedStyles` in `share.js`. It looks removable and isn't. **Guard**: none; check a copied image in the real extension.

### Text sat low and clipped, only on parkrun.com
**Symptom**: fine on screen, wrong in the PNG. **Cause**: html2canvas measures text in the live page, so it inherits parkrun's line height. **Fix**: `captureWithNeutralMetrics` in `share.js`. **Guard**: none, as the harness lacks parkrun's CSS. Check on the real page.

## Privacy

### "Forget everything" didn't
**Symptom**: roster preferences survived it. **Cause**: they were in the page's `localStorage`, which parkrun's scripts can read and settings cannot clear. **Fix**: use `PES.prefs`. The old value moves across the next time a roster page opens. **Guard**: "never stores anything where the page can read it".

### One click deleted everything
**Symptom**: no confirmation and no undo. **Cause**: the button cleared storage directly. **Fix**: a second step, with focus on Cancel. **Guard**: "asks before forgetting everything".

## Testing

### Phone emulation showed the desktop layout
**Symptom**: a 360px check passed while testing a 980px page. **Cause**: the harness had no viewport tag. **Fix**: added. Confirm `innerWidth` before trusting a narrow check. **Guard**: none.
