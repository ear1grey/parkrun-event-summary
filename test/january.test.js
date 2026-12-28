// The year cards in January, when people look back on the year just finished.
import { describe, expect, it } from 'vitest';
import { openPage, setToday } from './load.js';

const HISTORY = 'https://www.parkrun.org.uk/testville/results/eventhistory/';
const MINE = 'https://www.parkrun.org.uk/parkrunner/1001/all/';
const yearPicker = (w) => [...w.document.querySelectorAll('.pes-toolbar select')].find((s) => s.querySelector('[value="2026"]'));

function addNewYearsDayEvent(w) {
  const row = w.document.querySelector('tr[data-parkrun="4"]').cloneNode(true);
  Object.assign(row.dataset, { parkrun: '5', date: '2027-01-01', finishers: '120' });
  w.document.querySelector('tr[data-parkrun="4"]').before(row);
}

describe('opening on the right year', () => {
  it('opens My parkrun year on last year in January, with this year one click away', async () => {
    const w = await openPage('athlete-all.html', MINE, { before: (win) => setToday(win, 2027, 1, 1) });
    expect(yearPicker(w).value).toBe('2026');
    expect(w.document.querySelector('#pes-year').textContent).not.toContain('No parkruns this year');
    expect([...yearPicker(w).options].map((o) => o.value)).toEqual(['2027', '2026', '2025']);
  });

  it('opens event history on last year in January, even after a New Year\'s Day event', async () => {
    const w = await openPage('eventhistory.html', HISTORY, { before: (win) => { setToday(win, 2027, 1, 31); addNewYearsDayEvent(win); } });
    expect(yearPicker(w).value).toBe('2026');
    expect(w.document.querySelector('#pes-history').textContent).toContain('2026 in numbers');
  });

  it('moves on to the new year in February', async () => {
    const mine = await openPage('athlete-all.html', MINE, { before: (win) => setToday(win, 2027, 2, 1) });
    expect(yearPicker(mine).value).toBe('2027');
    const event = await openPage('eventhistory.html', HISTORY, { before: (win) => { setToday(win, 2027, 2, 1); addNewYearsDayEvent(win); } });
    expect(yearPicker(event).value).toBe('2027');
  });

  it('keeps to the new year in January when there was nothing last year', async () => {
    const w = await openPage('athlete-all.html', MINE, { before: (win) => setToday(win, 2028, 1, 5) });
    expect(yearPicker(w).value).toBe('2028');
  });
});

describe('Show the numbers', () => {
  it('appears once a year with runs is chosen, if the card opened on an empty one', async () => {
    const w = await openPage('athlete-all.html', MINE, { before: (win) => setToday(win, 2027, 2, 1) });
    const picker = yearPicker(w);
    picker.value = '2026';
    picker.dispatchEvent(new w.Event('change'));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    const details = w.document.querySelector('.pes-numbers');
    expect(details?.hidden).toBe(false);
  });
});
