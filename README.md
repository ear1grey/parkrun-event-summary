# parkrun Event Summary

## What is this?

A browser extension that adds shareable summaries to parkrun's own pages. It only ever works on the page you are looking at.

**Results pages** (latest or any past event):
- An infographic of the event: age profile, finish times, participants, PBs, first timers, run *and* volunteer milestones, distance and volunteers.
- **Copy image** or **Download** it, at its dynamic page width or live-previewed and reflowed for social media (square, 4:5 portrait or 9:16 story).
- **Copy summary**: a paragraph of the numbers for a Facebook or WhatsApp post. **Copy alt text**: a description of the image for accessible posts.
- **Sections**: hide the parts you don't want. Your choice is remembered.
- **Find me**: click **Find me** in the compact **My run** bar below the infographic, then click your name in the results table once. Every results page that includes you then gets a personal **My run** card showing your positions, age-group ranking, PB gap, runs to your next milestone, where you finished on the finish-time chart, and a direct link to **My parkrun year**.

**Event history pages** (`/results/eventhistory/`): a "year in numbers" or all-time card for the event, including its biggest turnout, fastest first finishers, how many events until the next round number, and an optional linear trend line across the chart.

**Your parkrunner page** (`/parkrunner/<id>/all/`): **My parkrun year**. It covers your runs, events, new events, km, fastest time, course PBs, longest weekly streak and milestones, with runs per month.

**Future roster pages** (`/futureroster/`), for Run Directors:
- **Print sheet**: one week's roster on a single A4 page, with tick boxes.
- **Still needed**: the unfilled roles for a chosen week, core roles first, to copy as text or as an image for a volunteers' group.
- **All weeks**: every published week on one landscape page.

e.g. open the [Portsmouth Lakeside latest results](https://www.parkrun.org.uk/portsmouthlakeside/results/latestresults/) and the infographic appears just under the header.

## Why does it exist?

I was inspired to create it when I saw a really cool infographic at my local parkrun, that was generated using a PowerPoint slide (that I think might have been) created by Steve Tyler (for Rushmoor parkrun) that may in turn have been based on [a design](https://www.facebook.com/greatsalternsparkrun/photos/pb.100080505252730.-2207520000/181070371149452/?type=3) by Ian Gregory (an RD at Great Salterns) - there are many examples on the Rushmoor and Great Salterns Parkrun results pages.  The process of getting the data into Powerpoint is quite cumbersome, so I wanted to see if I could simplify it, thus a chrome extension that builds the whole image in-page automatically (with no hunting-down or typing-in of numbers).

## Will it explode?

No.

Please note that this _is_ currently **beta release** software - i.e. it may not work perfectly, _yet_.  It was released in Jan 2024 and is actively being developeed.

## Can I help?

Quite probably!

If you code, fork [the repo](https://github.com/ear1grey/parkrun-event-summary), add stuff, send me a pull request.

- `npm test` runs the unit tests (Vitest + jsdom). They use synthetic pages in `test/fixtures/` whose structure is copied from parkrun's markup and whose names are all invented. They never touch the network.
- `npm run lint` runs ESLint on `src` and `test`.
- `npm run build` writes `pes.zip` / `pes.xpi`. Load it unpacked from `chrome://extensions`.
- `test/harness.html` is a local preview that runs the extension's scripts on a synthetic page with the `chrome.*` APIs stubbed. Serve the repo root (for example `python3 -m http.server 8765`) and open `/test/harness.html?fixture=big`, `?fixture=history&path=/testville/results/eventhistory/`, `?fixture=athlete&path=/parkrunner/1/all/` or `?fixture=futureroster.html&path=/testville/futureroster/`.

The test setup, results-page helpers and CI workflow come from Pete Johns' ([@johnsyweb](https://github.com/johnsyweb)) work in PR #11.

If you have an idea, a feature request, or want to report a bug, please [write about it here](https://github.com/ear1grey/parkrun-event-summary/issues).

## Is this an official parkrun tool?

No.  This tool is not affiliated in any way with PARKRUN LIMITED who oversee parkrun events.


# Privacy Policy

- The extension reads only the parkrun page you have open. It never fetches other pages, never contacts any server, and collects nothing.
- Everything it makes is aggregated: counts, times and percentages. **Images and copied text never contain anyone's name.**
- Two things are remembered, only on your device, in the extension's own storage:
  - which infographic sections you hid, and your preferred image size;
  - your own parkrunner ID, but only if you use **Find me**. **Not me – forget** removes it.
- The printable roster shows names on paper. That is the roster parkrun already publishes, for the Run Director's own use on the day.
