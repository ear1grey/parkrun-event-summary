// Stats -> words: a copyable summary for a social post, and alt text for the
// image so shared posts are accessible. Built from counts only; never names.
(function (global) {
  'use strict';

  const PES = global.PES;
  const n = (value) => Number(value ?? 0).toLocaleString('en-GB');
  const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
  // "1,735 km, or 9 laps of the M25"
  const withDistance = (km) => [`${n(km)} km`, PES.distanceWords(km)].filter(Boolean).join(', or ');

  function eventTitle(event) {
    return [event.name, event.number].filter(Boolean).join(' ');
  }

  PES.resultsReportText = function resultsReportText(s) {
    const lines = [`${eventTitle(s.event)}${s.event.date ? ` – ${s.event.date}` : ''}`];
    lines.push(`${plural(s.participants, 'finisher')} and ${plural(s.volunteers.count, 'volunteer')}.`);

    const highlights = [];
    if (s.first.total) {
      highlights.push(`${plural(s.first.total, 'first timer')}${s.first.anywhere ? ` (${n(s.first.anywhere)} at their first ever parkrun)` : ''}`);
    }
    if (s.pb.total) highlights.push(plural(s.pb.total, 'new PB'));
    if (s.milestones.total) highlights.push(plural(s.milestones.total, 'milestone'));
    if (highlights.length) lines.push(`${highlights.join(', ')}.`);

    if (s.times.fastest !== null) {
      lines.push(`Times from ${PES.formatTime(s.times.fastest)} to ${PES.formatTime(s.times.slowest)}, with a median of ${PES.formatTime(s.times.median)}.`);
    }
    lines.push(`Together we covered ${withDistance(s.distanceKm)}.`);
    if (s.volunteers.count) {
      const extras = [];
      if (s.volunteers.firstTime) extras.push(`${plural(s.volunteers.firstTime, 'first-time volunteer')}`);
      if (s.milestones.volunteer) extras.push(`${plural(s.milestones.volunteer, 'volunteer milestone')}`);
      lines.push(`Thank you to our ${plural(s.volunteers.count, 'volunteer')}${s.volunteers.roles ? ` across ${plural(s.volunteers.roles, 'role')}` : ''}${extras.length ? `, including ${extras.join(' and ')}` : ''}!`);
    }
    const waiting = [
      s.milestones.nextWeek && plural(s.milestones.nextWeek, 'parkrunner'),
      s.milestones.volunteerNextWeek && plural(s.milestones.volunteerNextWeek, 'volunteer'),
    ].filter(Boolean);
    if (waiting.length) {
      lines.push(`One away from a milestone: ${waiting.join(' and ')} – see you next week!`);
    }
    return lines.join('\n');
  };

  // `c` is the crowd (crowdStats), when it is part of the picture. Its peak
  // counts people with no barcode, as the picture does.
  PES.resultsAltText = function resultsAltText(s, c = null) {
    const parts = [`Infographic summarising ${eventTitle(s.event)}${s.event.date ? ` on ${s.event.date}` : ''}.`];
    const g = s.genders;
    const genderBits = [
      g.male && `${n(g.male)} male`,
      g.female && `${n(g.female)} female`,
      g.other && `${n(g.other)} other`,
      g.unknown && `${n(g.unknown)} without a barcode`,
    ].filter(Boolean);
    parts.push(`${plural(s.participants, 'participant')}${genderBits.length ? ` (${genderBits.join(', ')})` : ''}.`);
    parts.push(`${n(s.pb.total)} personal bests, ${n(s.first.total)} first timers, ${n(s.milestones.total)} milestones.`);
    if (s.ageProfile.length) {
      parts.push(`Age profile: ${s.ageProfile.map((b) => `${b.label} ${n(Object.values(b).filter((v) => typeof v === 'object').reduce((a, v) => a + v.pb + v.noPB, 0))}`).join(', ')}.`);
    }
    if (s.times.fastest !== null) {
      const peak = c?.peak ?? s.times.peak;
      if (c?.headline) parts.push(`${c.headline}.`);
      parts.push(`${c ? 'A chart stacks one mark for each finisher by finish time' : 'Finish times'}, ${PES.formatTime(s.times.fastest)} to ${PES.formatTime(s.times.slowest)}, with a median of ${PES.formatTime(s.times.median)}; busiest minute ${peak.minute}:00 to ${peak.minute}:59 with ${plural(peak.total, 'finisher')}.`);
    }
    if (s.averageAge !== null) parts.push(`Average age ${s.averageAge}.`);
    if (s.topAgeGrade !== null) parts.push(`Top age grade ${s.topAgeGrade}%.`);
    parts.push(`Total distance ${n(s.distanceKm)} km. ${plural(s.volunteers.count, 'volunteer')}.`);
    return parts.join(' ');
  };

  PES.personalText = function personalText(p) {
    const lines = [`My run at ${eventTitle(p.event)}${p.event.date ? ` – ${p.event.date}` : ''}`];
    if (p.time !== null) lines.push(`Time: ${PES.formatTime(p.time)}`);
    lines.push(`Position ${n(p.position)} of ${n(p.finishers)}`);
    if (p.ageGroup && p.ageGroupTotal) lines.push(`${n(p.ageGroupPosition)} of ${n(p.ageGroupTotal)} in ${p.ageGroup}`);
    if (p.ageGrade) lines.push(`Age grade ${p.ageGrade}%`);
    if (p.pb?.kind === 'new') lines.push('New PB!');
    if (p.pb?.kind === 'first') lines.push('First time here!');
    if (p.pb?.kind === 'gap' && p.pb.seconds > 0) lines.push(`${PES.formatTime(p.pb.seconds)} off my PB of ${PES.formatTime(p.pb.pbTime)}`);
    if (p.runsToNext) lines.push(`${plural(p.runsToNext, 'parkrun')} to my ${p.nextMilestone} ${p.event.juniors ? 'wristband' : 'milestone'}`);
    if (p.vols > 0) lines.push(`${plural(p.vols, 'volunteer credit')}${p.volsToNext ? ` (${n(p.volsToNext)} to V${p.nextVolunteerMilestone})` : ''}`);
    return lines.join('\n');
  };

  // `c` is the crowd I am ringed in, from crowdStats.
  PES.personalAltText = function personalAltText(p, c) {
    const parts = [`A card summarising one parkrunner's run at ${eventTitle(p.event)}${p.event.date ? ` on ${p.event.date}` : ''}.`];
    if (p.time !== null) parts.push(`Finish time ${PES.formatTime(p.time)}${{ new: ', a new PB', first: ', first time here' }[p.pb?.kind] ?? ''}.`);
    parts.push(`Position ${n(p.position)} of ${n(p.finishers)}${p.ageGroup && p.ageGroupTotal ? `, and ${n(p.ageGroupPosition)} of ${n(p.ageGroupTotal)} in ${p.ageGroup}` : ''}.`);
    if (p.ageGrade) parts.push(`Age grade ${Number(p.ageGrade).toFixed(1)}%.`);
    if (p.runsToNext) parts.push(`${plural(p.runsToNext, 'parkrun')} to go until the ${p.nextMilestone} ${p.event.juniors ? 'wristband' : 'club'}.`);
    if (p.vols > 0) parts.push(`${plural(p.vols, 'volunteer credit')}${p.volsToNext ? `, ${n(p.volsToNext)} to go until the V${p.nextVolunteerMilestone} club` : ''}.`);
    if (c.crowd.length) parts.push(`A chart stacks one mark for each finisher by finish time, ${PES.formatTime(c.crowd[0].time)} to ${PES.formatTime(c.crowd.at(-1).time)}, with a median of ${PES.formatTime(c.median)}; mine is ringed.`);
    return parts.join(' ');
  };

  PES.historyText = function historyText(h) {
    const scope = h.year ? `in ${h.year}` : 'so far';
    const lines = [`${h.name} ${scope}`];
    lines.push(`${plural(h.events, 'event')}, ${plural(h.finishes, 'finish', 'finishes')} and ${plural(h.volunteerSlots, 'volunteer slot')}.`);
    lines.push(`On average ${n(h.averageFinishers)} finishers and ${n(h.averageVolunteers)} volunteers each week.`);
    if (h.finishes) lines.push(`Together that’s ${withDistance(h.km)}.`);
    if (h.biggest) lines.push(`Biggest turnout: ${n(h.biggest.finishers)} at event #${h.biggest.number}.`);
    if (h.nextRound) lines.push(`${plural(h.nextRound.eventsAway, 'event')} to go until #${h.nextRound.number}!`);
    return lines.join('\n');
  };

  PES.historyAltText = function historyAltText(h) {
    const scope = h.year ? `in ${h.year}` : 'across the whole history';
    const records = h.year ? h.series.filter((e) => e.record).length : 0;
    return `Infographic summarising ${h.name} ${scope}: ${plural(h.events, 'event')}, ${plural(h.finishes, 'finish', 'finishes')}, ${plural(h.volunteerSlots, 'volunteer slot')}, an average of ${n(h.averageFinishers)} finishers per event${h.biggest ? `, and a biggest turnout of ${n(h.biggest.finishers)} at event #${h.biggest.number}` : ''}. A bar chart shows finishers at each event.${records ? ` It highlights ${plural(records, 'new attendance record')}.` : ''}`;
  };

  PES.yearText = function yearText(y) {
    const lines = [`My parkrun ${y.year}`];
    lines.push(`${plural(y.runs, 'parkrun')} at ${plural(y.events, 'event')}${y.newEvents ? ` (${n(y.newEvents)} new to me)` : ''} – ${withDistance(y.km)}.`);
    if (y.fastest) lines.push(`Fastest: ${PES.formatTime(y.fastest.time)} at ${y.fastest.event}.`);
    if (y.coursePBs) lines.push(`${plural(y.coursePBs, 'course PB')}.`);
    if (y.longestStreak > 1) lines.push(`Longest streak: ${n(y.longestStreak)} weeks in a row.`);
    if (y.milestones.length) lines.push(`Milestones: ${y.milestones.join(', ')}.`);
    return lines.join('\n');
  };

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // "2025-03-01" -> "1 Mar 2025"; with { month: true }, "Mar 2025".
  PES.formatDate = function formatDate(iso, { month = false } = {}) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return month ? `${MONTH_NAMES[m - 1]} ${y}` : `${d} ${MONTH_NAMES[m - 1]} ${y}`;
  };

  // One runner at one event. `event` is the event's name, never the runner's.
  PES.eventRunnerText = function eventRunnerText(s, event) {
    const lines = [`My runs at ${event}`];
    lines.push(`${plural(s.runs, 'run')} since ${PES.formatDate(s.first, { month: true })}.`);
    lines.push(`Fastest: ${PES.formatTime(s.fastest.time)} (${PES.formatDate(s.fastest.date)}). Typical: ${PES.formatTime(s.medianTime)}.`);
    if (s.bestAgeGrade) lines.push(`Best age grade: ${s.bestAgeGrade.ageGrade.toFixed(2)}%.`);
    if (s.coursePBs) lines.push(`${plural(s.coursePBs, 'course PB')}.`);
    if (s.years.length > 1) {
      lines.push(`Best each year: ${s.years.map((y) => `${y.year} ${PES.formatTime(y.bestTime)}`).join(', ')}.`);
    }
    return lines.join('\n');
  };

  PES.eventRunnerAltText = function eventRunnerAltText(s, event, mode) {
    const grade = mode === 'ageGrade';
    const best = (y) => {
      if (!grade) return PES.formatTime(y.bestTime);
      return y.bestAgeGrade === null ? 'none' : `${y.bestAgeGrade.toFixed(1)}%`;
    };
    const yearly = s.years.map((y) => `${y.year} ${best(y)} from ${plural(y.runs, 'run')}`);
    return `A card summarising one parkrunner's ${plural(s.runs, 'run')} at ${event} since ${PES.formatDate(s.first, { month: true })}: fastest ${PES.formatTime(s.fastest.time)}, typical ${PES.formatTime(s.medianTime)}${s.bestAgeGrade ? `, best age grade ${s.bestAgeGrade.ageGrade.toFixed(2)}%` : ''}, ${plural(s.coursePBs, 'course PB')}. A chart plots the ${grade ? 'age grade' : 'time'} of every run with a rolling typical line. Bars show the best ${grade ? 'age grade' : 'time'} each year: ${yearly.join('; ')}. A histogram shows how many runs finished in each minute.`;
  };

  PES.yearAltText = function yearAltText(y) {
    return `A year-in-review card for a parkrunner's ${y.year}: ${plural(y.runs, 'parkrun')} at ${plural(y.events, 'event')}, ${n(y.km)} km${y.fastest ? `, fastest time ${PES.formatTime(y.fastest.time)}` : ''}, longest streak ${n(y.longestStreak)} weeks. A bar chart shows runs per month: ${y.months.map((c, i) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i]} ${c}`).join(', ')}.`;
  };

  // "18h 42m", or "42 min" under an hour.
  PES.formatDuration = function formatDuration(seconds) {
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  };

  // ---- Alt text for the posters ----------------------------------------------

  PES.ringsAltText = function ringsAltText(r) {
    const first = r.perYear[0].year;
    const stops = r.stopsAt ? ` The ${r.year} ring stops at the latest event, on ${PES.formatDate(r.stopsAt)}.` : '';
    const times = r.records.length;
    const dots = times ? ` ${times === 1 ? 'A white dot marks the one time' : `White dots mark the ${n(times)} times`} the attendance record was broken.` : '';
    return `A chart of ${r.name} drawn as the rings of a tree trunk, one ring a year from ${first} to ${r.year}.${stops} ${r.headline}. ${plural(r.perYear.at(-1).finishes, 'finish', 'finishes')} in ${r.year}, and ${n(r.finishes)} in all at ${plural(r.events.length, 'event')}.${dots} The biggest crowd was ${n(r.record.finishers)} on ${PES.formatDate(r.record.date)}.${r.gaps.length ? ` There were no events ${r.gaps.map((g) => `from ${PES.formatDate(g.from, { month: true })} to ${PES.formatDate(g.to, { month: true })}`).join(', or ')}.` : ''}`;
  };

  PES.saturdaysAltText = function saturdaysAltText(s) {
    return `A chart of a parkrunner's ${s.year}, one circle for each parkrun, month by month. ${s.headline}. ${plural(s.runs, 'parkrun')} at ${plural(s.places, 'place')}${s.home && s.awayDays ? `, ${n(s.atHome)} of them at ${s.home}` : ''}${s.home && !s.awayDays ? `, ${s.home}` : ''}. ${[s.kinds.new && plural(s.kinds.new, 'first visit'), s.coursePBs && plural(s.coursePBs, 'course PB'), `${PES.formatDuration(s.totalTime)} on the course`].filter(Boolean).join(', ')}.`;
  };

  PES.runsAltText = function runsAltText(s, event) {
    return `A chart of one parkrunner's ${plural(s.runs, 'run')} at ${event}, one line for each, clockwise from ${PES.formatDate(s.first, { month: true })} to ${PES.formatDate(s.last, { month: true })}. Longer lines are faster. ${s.headline}. Fastest ${PES.formatTime(s.fastest.time)} on ${PES.formatDate(s.fastest.date)}, typical ${PES.formatTime(s.medianTime)}, ${plural(s.coursePBs, 'course PB')}.`;
  };

  PES.vestWords = function vestWords(vests) {
    return [
      vests.rd && plural(vests.rd, 'Run Director'),
      vests.volunteer && plural(vests.volunteer, 'volunteer'),
      vests.parkwalker && plural(vests.parkwalker, 'parkwalker'),
      vests.tail && plural(vests.tail, 'tail walker'),
    ].filter(Boolean);
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
