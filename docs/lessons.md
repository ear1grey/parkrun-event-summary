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

### Show the numbers never appeared
**Symptom**: none reported; found while testing January. If My parkrun year opened on a year with no runs, picking a year with some still gave no "Show the numbers". **Cause**: the toolbar only made the panel if the card had a chart when it first drew. **Fix**: always make it, and hide it while there is nothing to list. **Guard**: "appears once a year with runs is chosen, if the card opened on an empty one".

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

## Dates

### The year in progress ran ahead of itself
**Symptom**: caught before release, by pretending it was mid-March. The latest tree ring reached into April, and back into the previous November. **Cause**: each week is averaged with four either side, and the average wrapped round the year into weeks with no events yet. **Fix**: an unfinished year is averaged only over the weeks it has had, and its ring is cut square at both ends. **Guard**: "stops an unfinished year's ring at its latest event". Look at anything yearly as it would be in January and March, not only in December.

### Both year cards jumped to an empty year on 1 January
**Symptom**: caught a week early by setting the clock forward. My parkrun year opened on "No parkruns this year – yet!", and event history on one New Year's Day event, in the very week people want the year just gone. **Cause**: both opened on the newest year, however little was in it. **Fix**: `PES.openingYear` keeps to last year through January, if there is one. **Guard**: `january.test.js`.

## Layout, colour and print

### The ages were too flat to compare
**Symptom**: with 306 finishers at Page width, the tallest age bar (75 people) was 27px high, so 45, 51 and 54 looked the same. **Cause**: `arrange.js` gives each box the least height it asks for and the chart takes the rest. The ages asked for 236 units, and their words use 182 of those. **Fix**: at Page width, `withTallerAges` in `picture.js` makes the tallest age as tall as the busiest column, and the picture grows to fit. The chart keeps its size, and no box says less than it did. Square, Portrait and Story have no height to spare, so they are unchanged. **Guard**: "the tallest age stands about as tall as the busiest column" and "taller ages cost no other box its details".

### A first year was praised for beating itself
**Symptom**: winding the tree rings back to the first year said "Our three biggest crowds to that point came in 2016", when 2016 was all there was. **Cause**: the headline rules were written when the poster never showed fewer than two years. **Fix**: a first year just says how many events there have been. **Guard**: "finds no news in a first year beating itself". When a control can reach a new state, read the words it shows at both ends.

### A year's name fell off the edge of its ring
**Symptom**: winding back to 2019 put the corner of a black "2018" on the dark background. **Cause**: a name's colour was chosen for its own ring, and only the ring's width was checked, not what the corners landed on. **Fix**: each name is tested against whatever is behind it and moves round the ring until it reads at 4.5:1. **Guard**: "keeps each year name readable on whatever is behind it".

### Years on the pale tree rings were hard to read
**Symptom**: caught before release. A white year on a light ring was 2.7:1. **Cause**: one ink for wood that runs from dark to light. **Fix**: `PES.ringColours` picks black or white for each ring. **Guard**: "writes years in an ink that shows on any ring".

### All weeks printed a blank second page
**Symptom**: a spare sheet after the landscape grid. **Cause**: an on-screen `min-height` of 210mm inside a printable height of 190mm. **Fix**: no minimum when printing. **Guard**: "lets the all-weeks grid print on one sheet". It checks the rule, not the paper, so print to PDF after changing roster styles.

### The roster was cut off when zoomed in
**Symptom**: at 320px wide, the left of the sheet could not be scrolled to. **Cause**: `align-items: center` pushes oversized content past the left edge. **Fix**: `margin-inline: auto` on the children. **Guard**: none, as jsdom has no layout. Check it at 320px.

### Surnames printed as pale grey
**Symptom**: names were hard to read on paper. **Cause**: brand orange is 2:1 on white. **Fix**: bold black. Orange is for dark backgrounds only. **Guard**: "prints surnames in black".

### Chip and field colours were too faint
**Symptom**: the 250 club chip was 3.49:1 and settings fields were 1.31:1. **Cause**: colours picked by eye, and `opacity` lowering contrast unnoticed. **Fix**: 4.5:1 for text, 3:1 for control borders, no `opacity` on text. **Guard**: the palette tests.

## Copied images

### The event number fell off the title in copied images
**Symptom**: fine on screen, but in the image "#666" sat under the title, across the line below. Every size had it. **Cause**: `inlineComputedStyles` pins the title box at its computed width, rounded to 281.992px, when its contents needed 281.9921875px, so they wrapped. **Fix**: the box takes the spare width. **Guard**: "gives a card's title box the spare width". Anything that wraps and is only as wide as its contents can do this.

### The median ran through the words above the peak
**Symptom**: a dashed line down the middle of "Peak: 31 at 33 mins" when the two were close. **Cause**: the median's label avoided those words, but its line didn't. **Fix**: the line starts beneath them. **Guard**: "never runs the median through the words above the peak".

### Copied images had blank strips down their sides
**Symptom**: a Portrait or Story image of the boxes was shrunk to fit, or floated in the middle. **Cause**: the boxes were as tall as their words made them, which was never quite the shape of the image. **Fix**: `refit` in `bento.js` gives the histogram whatever height is spare, up to `PES.fullHeight`. **Guard**: "takes up the slack, so an image size is filled exactly". jsdom has no layout, so check the real heights in a browser too. A hidden tab draws about once a second: wait before measuring.

### Every box was taller on parkrun than in the harness
**Symptom**: headline boxes were over 200px tall for three short lines, and a Portrait image came out 720 by 1068 with blank strips down its sides. **Cause**: parkrun pads every `<p>` by 16px, from a rule with an ID in it, which beats any class of ours. **Fix**: nothing we add to parkrun's pages is a `<p>`. **Guard**: "cannot stretch our cards". The harness has none of parkrun's CSS, so measure on a real page.

### Posters don't use html2canvas, so keep it that way
**Symptom**: none; a choice made because of the entries below. **Cause**: every copied-image fault here came from html2canvas redrawing the page's HTML. **Fix**: posters are drawn on a canvas at the size of the image, and copying draws a fresh one, without the hover label. **Guard**: "is copied at the size chosen, without html2canvas".

### People without a barcode were missing from the crowd
**Symptom**: 306 finishers, 288 dots. **Cause**: parkrun gives them a place but no time, and anyone without a time was dropped. The fixtures had given them times, so the tests passed. **Fix**: each stands beside whoever finished just ahead. The median still uses real times only. **Guard**: "stands people with no barcode beside whoever finished just ahead", and "agrees with the boxes on the peak", as for a while the two layouts gave different ones.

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

### A test was going to fail by itself in February
**Symptom**: none yet; the My parkrun year tests passed only while the real year had runs in the fixture. **Cause**: the card reads today's date and the fixture doesn't move. **Fix**: `setToday` in `load.js` sets the page's clock. Use it for anything that depends on the date. **Guard**: none.

### Phone emulation showed the desktop layout
**Symptom**: a 360px check passed while testing a 980px page. **Cause**: the harness had no viewport tag. **Fix**: added. Confirm `innerWidth` before trusting a narrow check. **Guard**: none.
