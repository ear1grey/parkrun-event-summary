# parkrun Event Summary

A browser extension for parkrun participants and Run Directors that adds shareable summaries and volunteer roster tools directly onto parkrun's own pages across all 22 international parkrun sites.

**Install:** [Chrome Web Store](https://chromewebstore.google.com/detail/parkrun-event-summary/nfdbgfodockojbhmenjohphggbokgmaf) (also Edge, Brave, Opera and Vivaldi) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/parkrun-event-summary/)

![Event summary infographic](store/01-event-summary.png)

## What it does

Install the extension and visit the parkrun website — the relevant summary or toolbar is added automatically to the page you have open.

### Results pages (latest or any past event)
- **Event infographic**: participants, PBs, first timers, volunteers, combined distance, age profile, finish times (with peak and median callouts), and run *and* volunteer milestones — including junior parkrun 2K wristband milestones on `-juniors/` pages.
- **Copy image** or **Download** as PNG, at its dynamic page width or live-previewed and reflowed for social media: Square (`1:1`), Portrait (`4:5`), or Story (`9:16`).
- **Copy summary** (ready-to-post paragraph for Facebook or WhatsApp) and **Copy alt text** (accessible image description).
- **Sections**: show or hide individual panels; your choices are remembered automatically.
- **Find me / My run**: start typing your name in the **Find me** box in the compact **My run** bar below the infographic and pick yourself from the suggestions (taken from this page's results; only your parkrunner ID is kept). Every results page that includes you then gets a personal **My run** card showing your positions, age-group rank, PB gap, runs to your next milestone, where you finished on the finish-time chart, and a direct link to **My parkrun year**.

For example, open the [Portsmouth Lakeside latest results](https://www.parkrun.org.uk/portsmouthlakeside/results/latestresults/) and the infographic appears at the top of the results page.

### Event history pages (`/results/eventhistory/`)
A shareable "year in numbers" or all-time card for the event, including attendance over time, an optional linear trend line, biggest turnout, fastest first finishers, and how many events remain until the next milestone event number.

### Your parkrunner page (`/parkrunner/<id>/all/`)
**My parkrun year**: an annual summary covering runs, events, new events, distance, fastest time, course PBs, longest weekly streak, milestones, and runs per month.

### Your page at one event (`/<event>/parkrunner/<id>/`)
**My runs at <event>**: runs there, fastest and typical times, course PBs and best age grade, plus a trend of every run (time or age grade, with a rolling typical line), your best each year, and how your finish times spread.

### Future roster pages (`/futureroster/`), for Run Directors
- **Print sheet**: formats one week's roster onto a single A4 page with check boxes for event day.
- **Still needed**: lists unfilled roles for a chosen week (core roles first), ready to copy as text or as an image for volunteer appeals.
- **All weeks**: displays every published week on one landscape page.

### Your club at a parkrun (`/<event>/groups/<club number>/`)
**[Club] at [parkrun]**: parkrun's page for a club at one event lists every member who has ever run there, with their parkruns there and in total. The card summarises it, all time: members, parkruns here, what share of their parkruns that is, regulars (at least half their parkruns here), a chart of how often members come, and milestone clubs by each member's total. Never names.

### Club reports (`parkrun.com/results/consolidatedclub/`), opt-in
**Where we ran**: parkrun's weekly consolidated club report lists every member of a club who ran that Saturday, parkrun by parkrun. The card turns it into a shareable summary: members who ran, how many parkruns, members at each parkrun (your home parkrun highlighted), median and fastest times, and first finishers. Never names.

These reports are on parkrun.com rather than a country site, so this is off until you switch it on in the extension's settings and your browser asks you to allow it.

### Settings and toolbar button
Click the extension's toolbar button (or open its options) to:
- set your **home parkrun** (paste its address, or use the parkrun page you're on) and get quick links to its latest results, event history and future roster;
- open **My parkrun year** once you've used **Find me**;
- link to your **club's weekly report** (picked up from your results row by Find me, or paste your club's link), and switch on **Where we ran**;
- see everything the extension has stored, and **forget everything** in one click.

## Privacy Policy

- The extension reads only the parkrun page you have open. It never fetches other pages, never contacts any external server, and collects nothing.
- Summaries and infographics use aggregated counts, times, and percentages. **Images and copied text never contain anyone's name.**
- Only these are saved, locally on your device:
  - display preferences (hidden infographic sections, preferred image size, event history trend line toggle, and printable roster options);
  - your own parkrunner ID and your club's name and number, only if you use **Find me** (**Not me – forget** deletes both);
  - your home parkrun's address and name, and your club, only if you set them in settings.
- Settings shows all of this and has a **Forget everything** button.
- Reading parkrun.com club reports is an optional permission, off until you switch it on; you can switch it off again in settings or in your browser's extension settings.
- The printable roster shows names on paper — that is the roster parkrun already publishes, formatted for the Run Director's use on event day.

## Why does it exist?

I built this after seeing a great event infographic at my local parkrun made from a PowerPoint slide (created by Steve Tyler for Rushmoor parkrun, inspired by [a design](https://www.facebook.com/greatsalternsparkrun/photos/pb.100080505252730.-2207520000/181070371149452/?type=3) by Ian Gregory, an RD at Great Salterns). Getting the data into PowerPoint by hand was tedious, so this extension builds the whole summary automatically right on the results page — no hunting down or typing in numbers.

## Contributing & development

Fork [the repository](https://github.com/ear1grey/parkrun-event-summary) and open a pull request, or report bugs and request features via [GitHub Issues](https://github.com/ear1grey/parkrun-event-summary/issues).

```bash
npm install
npm test        # unit tests (Vitest + jsdom) using synthetic fixtures; no network access
npm run lint    # ESLint on src and test
npm run build   # builds pes.zip and pes.xpi (load unpacked from chrome://extensions)
```

To preview cards locally without touching parkrun.org, serve the repo root (e.g. `python3 -m http.server 8765`) and open `test/harness.html` with a fixture query:
- `/test/harness.html?fixture=big` — results infographic & Find me
- `/test/harness.html?fixture=history&path=/testville/results/eventhistory/` — event history
- `/test/harness.html?fixture=athlete&path=/parkrunner/1/all/` — My parkrun year
- `/test/harness.html?fixture=athleteevent&path=/testville/parkrunner/1/` — My runs at one event
- `/test/harness.html?fixture=consolidatedclub.html&path=/results/consolidatedclub/` — Where we ran (club report)
- `/test/harness.html?fixture=groups.html&path=/testville/groups/1234/` — club at a parkrun
- `/test/settings-harness.html` (add `?popup` for the toolbar popup) — settings page, with the `chrome.*` APIs stubbed
- `/test/harness.html?fixture=futureroster.html&path=/testville/futureroster/` — future roster tools

The test setup, results-page helpers, and CI workflow originated from Pete Johns' ([@johnsyweb](https://github.com/johnsyweb)) work in PR #11.

## Disclaimer

This is an independent community tool and is not affiliated with parkrun Limited. Released under the ISC licence.
