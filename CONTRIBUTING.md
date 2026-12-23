# Contributing

Bug reports and pull requests are welcome on [GitHub](https://github.com/ear1grey/parkrun-event-summary/issues).

```bash
npm install
npm test        # Vitest + jsdom on synthetic fixtures; no network access
npm run lint
npm run build   # makes pes.zip and pes.xpi
```

## Rules

- **This page only.** Read the parkrun page the user has open. Never fetch another, and never send anything anywhere.
- **No names** in images, copied text, alt text or chart tables. The printed roster is the one exception.
- **Store with `PES.prefs`**, never the page's `localStorage`.
- **Nothing extra inside a card.** Cards become images. Tables, hidden text and controls belong in the toolbar.
- **Use the shared pieces**: `PES.createCard(id, label)`, `PES.ui`, `PES.addShareToolbar` and `PES.labelled`. They carry the accessibility work. New charts must pass `describe` and `numbers`.
- **Every bug fix adds a test and an entry in [docs/lessons.md](docs/lessons.md).**

## Before merging a visible change

The tests cover roles, labels, focus and palette contrast. They have no layout, so check these by hand:

- [ ] Use it with the keyboard alone. Focus is always visible and never jumps to the top of the page.
- [ ] View it at 320px wide, or 400% zoom. Nothing is cut off.
- [ ] Text is at least 12px and 4.5:1; control borders are 3:1. Colour is never the only clue.
- [ ] Copy the image at every size and look at it.
- [ ] Print the roster to PDF: one page, readable in greyscale.
- [ ] Load the unpacked extension from `chrome://extensions` and try a real parkrun page, as its CSS can change ours.
- [ ] For new controls or messages, listen with a screen reader.

## Previewing without parkrun

Serve the repo root and open the harness. It uses invented data and stubs the `chrome.*` APIs.

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

- `/test/harness.html?fixture=big`: results infographic and Find me
- `/test/harness.html?fixture=history&path=/testville/results/eventhistory/`: event history
- `/test/harness.html?fixture=athlete&path=/parkrunner/1/all/`: My parkrun year
- `/test/harness.html?fixture=athleteevent&path=/testville/parkrunner/1/`: My runs at one event
- `/test/harness.html?fixture=consolidatedclub.html&path=/results/consolidatedclub/`: Where we ran
- `/test/harness.html?fixture=groups.html&path=/testville/groups/1234/`: club at a parkrun
- `/test/harness.html?fixture=futureroster.html&path=/testville/futureroster/`: roster tools
- `/test/settings-harness.html`: settings (add `?popup` for the toolbar popup)
