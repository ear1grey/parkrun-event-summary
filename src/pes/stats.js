// Plain data -> numbers. No DOM, no names: everything here is a count, a
// time or a percentage, so anything built from it is safe to share.
(function (global) {
  'use strict';

  const PES = global.PES;
  const GENDERS = ['male', 'female', 'other', 'unknown'];

  function zeroes(keys) {
    return Object.fromEntries(keys.map((k) => [k, 0]));
  }

  function isJuniorAgeGroup(ageGroup) {
    return /^J/.test(ageGroup ?? '');
  }

  // Midpoint of an age group such as "VM35-39" (37) or "JW10" (10).
  function ageGroupMidpoint(ageGroup) {
    const ages = String(ageGroup).replace(/\D/g, '-').split('-').filter(Boolean).map(Number);
    if (ages.length === 0) return null;
    return (ages[0] + ages[ages.length - 1]) / 2;
  }

  // Decade buckets for the age profile chart, by gender and PB.
  function ageProfile(finishers) {
    const buckets = {};
    for (const f of finishers) {
      const group = f.ageGroup;
      if (!group || group.includes('---') || /WWC|MWC/.test(group)) continue;
      const age = parseInt((group.match(/(\d{1,2})/) ?? [])[1], 10);
      if (Number.isNaN(age)) continue;
      const lower = Math.floor(age / 10) * 10;
      if (!buckets[lower]) buckets[lower] = Object.fromEntries(GENDERS.map((g) => [g, { pb: 0, noPB: 0 }]));
      buckets[lower][f.gender][f.newPB ? 'pb' : 'noPB'] += 1;
    }
    const lowers = Object.keys(buckets).map(Number).sort((a, b) => a - b);
    return lowers.map((lower, i) => ({
      label: lower < 20
        ? '<20'
        : i === lowers.length - 1 && lowers.length > 1
          ? `${lower}+`
          : `${lower}-${lower + 9}`,
      ...buckets[lower],
    }));
  }

  // People with no barcode have a place but no time, so each is stood beside
  // whoever finished just ahead. For charts only: medians use real times.
  function inPlace(finishers) {
    let ahead = finishers.find((f) => f.time !== null)?.time;
    if (ahead === undefined) return [];
    return finishers.map((f) => {
      ahead = f.time ?? ahead;
      return { ...f, time: ahead };
    });
  }

  // Fastest, median and slowest times, plus the per-minute profile and its
  // busiest minute. Shared by the results card and the club card. The profile
  // is of `everyone`, if some of them have no time of their own.
  PES.timesSummary = function timesSummary(finishers, everyone = finishers) {
    const times = finishers.map((f) => f.time).filter((t) => t !== null);
    const profile = finishTimeProfile(everyone);
    const peak = profile.reduce((best, b) => (b.total > (best?.total ?? -1) ? b : best), null);
    return {
      fastest: times.length ? Math.min(...times) : null,
      median: PES.median(times),
      slowest: times.length ? Math.max(...times) : null,
      profile,
      peak: peak ? { minute: peak.minute, total: peak.total } : null,
    };
  };

  // Finishers per minute of finish time, split by gender where known (club
  // reports give no gender, so those only count towards the total).
  function finishTimeProfile(finishers) {
    const times = finishers.filter((f) => f.time !== null);
    if (times.length === 0) return [];
    const minutes = times.map((f) => Math.floor(f.time / 60));
    const first = Math.min(...minutes);
    const last = Math.max(...minutes);
    const profile = [];
    for (let m = first; m <= last; m += 1) profile.push({ minute: m, ...zeroes(GENDERS), total: 0 });
    times.forEach((f, i) => {
      const bucket = profile[minutes[i] - first];
      if (f.gender in bucket) bucket[f.gender] += 1;
      bucket.total += 1;
    });
    return profile;
  }

  function runMilestoneList(juniors) {
    return juniors ? PES.JUNIOR_MILESTONES : PES.RUN_MILESTONES;
  }

  // True if this many runs is a milestone today for this finisher.
  function hitsRunMilestone(f, runs, juniors) {
    if (!runMilestoneList(juniors).includes(runs)) return false;
    // The adult 10 club is for under-18s only.
    return juniors || runs !== 10 || isJuniorAgeGroup(f.ageGroup);
  }

  PES.resultsStats = function resultsStats(data) {
    const { finishers, volunteers, event } = data;
    const juniors = event.juniors;

    const genders = zeroes(GENDERS);
    const pb = zeroes(GENDERS);
    const first = { anywhere: 0, here: 0 };
    const runMilestones = Object.fromEntries(runMilestoneList(juniors).map((m) => [m, 0]));
    let milestonesNextWeek = 0;
    let ageTotal = 0;
    let ageCount = 0;

    for (const f of finishers) {
      genders[f.gender] += 1;
      if (f.newPB) pb[f.gender] += 1;
      if (f.firstTimer) first[f.runs === 1 ? 'anywhere' : 'here'] += 1;
      if (f.runs !== null && hitsRunMilestone(f, f.runs, juniors)) runMilestones[f.runs] += 1;
      if (f.runs !== null && hitsRunMilestone(f, f.runs + 1, juniors)) milestonesNextWeek += 1;
      const mid = f.ageGroup ? ageGroupMidpoint(f.ageGroup) : null;
      if (mid !== null) {
        ageTotal += mid;
        ageCount += 1;
      }
    }

    // Volunteer credits include today's, so a credit count that lands exactly
    // on a milestone means it was reached today (issue #9).
    const volunteerMilestones = Object.fromEntries(PES.VOLUNTEER_MILESTONES.map((m) => [m, 0]));
    let volunteerMilestonesNextWeek = 0;
    for (const v of volunteers) {
      if (v.credits in volunteerMilestones) volunteerMilestones[v.credits] += 1;
      if (v.credits !== null && PES.VOLUNTEER_MILESTONES.includes(v.credits + 1)) volunteerMilestonesNextWeek += 1;
    }

    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    const ageGrades = finishers.map((f) => f.ageGrade).filter((g) => g !== null && !Number.isNaN(g));
    const roles = new Set(volunteers.flatMap((v) => v.roles));

    return {
      event,
      participants: finishers.length,
      genders,
      pb: { ...pb, total: sum(pb) },
      first: { ...first, total: first.anywhere + first.here },
      runMilestones,
      volunteerMilestones,
      milestones: {
        run: sum(runMilestones),
        volunteer: sum(volunteerMilestones),
        total: sum(runMilestones) + sum(volunteerMilestones),
        nextWeek: milestonesNextWeek,
        volunteerNextWeek: volunteerMilestonesNextWeek,
      },
      averageAge: ageCount ? Math.round(ageTotal / ageCount) : null,
      topAgeGrade: ageGrades.length ? Math.max(...ageGrades) : null,
      distanceKm: finishers.length * (juniors ? 2 : 5),
      times: PES.timesSummary(finishers, inPlace(finishers)),
      ageProfile: ageProfile(finishers),
      volunteers: {
        count: data.volunteerCount,
        roles: roles.size,
        firstTime: volunteers.filter((v) => v.credits === 1).length,
        ranToday: volunteers.filter((v) => v.ranToday).length,
        parkwalkers: volunteers.filter((v) => v.roles.some((r) => /^park ?walker/i.test(r))).length,
      },
    };
  };

  // One runner's view of today's results, picked out by their own parkrunner
  // ID. Rendered without their name.
  PES.personalStats = function personalStats(data, athleteId) {
    const { finishers, event } = data;
    const me = finishers.find((f) => f.athleteId && f.athleteId === String(athleteId));
    if (!me) return null;

    const sameGender = finishers.filter((f) => f.gender === me.gender);
    const sameAge = finishers.filter((f) => f.ageGroup && f.ageGroup === me.ageGroup);
    const rank = (list) => list.filter((f) => f.position < me.position).length + 1;
    const ageRank = rank(sameAge);

    const juniors = event.juniors;
    const next = me.runs === null ? null : PES.nextMilestone(me.runs, { juniors, junior: isJuniorAgeGroup(me.ageGroup) });
    const nextVol = me.vols > 0 ? PES.nextMilestone(me.vols, { volunteer: true }) : null;

    let pb = null;
    if (me.firstTimer) pb = { kind: 'first' };
    else if (me.newPB) pb = { kind: 'new' };
    else if (me.pbTime !== null && me.time !== null) pb = { kind: 'gap', seconds: me.time - me.pbTime, pbTime: me.pbTime };

    return {
      event,
      time: me.time,
      position: me.position,
      finishers: finishers.length,
      genderPosition: rank(sameGender),
      genderTotal: sameGender.length,
      gender: me.gender,
      ageGroup: me.ageGroup,
      ageGroupPosition: ageRank,
      ageGroupTotal: sameAge.length,
      // Share of your age group you finished ahead of.
      ageGroupAhead: sameAge.length > 1 ? Math.round(((sameAge.length - ageRank) / (sameAge.length - 1)) * 100) : null,
      ageGrade: me.ageGrade,
      runs: me.runs,
      nextMilestone: next,
      runsToNext: next === null ? null : next - me.runs,
      vols: me.vols,
      nextVolunteerMilestone: nextVol,
      volsToNext: nextVol === null ? null : nextVol - me.vols,
      pb,
      minute: me.time === null ? null : Math.floor(me.time / 60),
    };
  };

  // Ordinary least-squares linear trend across an evenly spaced series.
  // Returns null if fewer than 2 points exist.
  PES.linearTrend = function linearTrend(values) {
    const n = values.length;
    if (n < 2) return null;
    const xMean = (n - 1) / 2;
    const yMean = values.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = i - xMean;
      num += dx * (values[i] - yMean);
      den += dx * dx;
    }
    const slope = den ? num / den : 0;
    const intercept = yMean - slope * xMean;
    return {
      slope,
      intercept,
      start: intercept,
      end: intercept + slope * (n - 1),
      delta: slope * (n - 1),
    };
  };

  // The events that broke the attendance record. The first event set it, so it
  // isn't one of them.
  function recordBreakers(events) {
    let top = events[0]?.finishers ?? 0;
    return events.filter((e) => {
      if (e.finishers <= top) return false;
      top = e.finishers;
      return true;
    });
  }

  // Summary of an event's history for one year, or for all time when year is null.
  PES.historyStats = function historyStats(history, year) {
    const all = history.events;
    const events = year ? all.filter((e) => e.date.startsWith(String(year))) : all;
    const record = (list, key) => list.reduce((best, e) => (e[key] > (best?.[key] ?? -1) ? e : best), null);
    const fastest = (list, key) => list.filter((e) => e[key]).reduce((best, e) => (e[key] < (best?.[key] ?? Infinity) ? e : best), null);
    const total = (key) => events.reduce((a, e) => a + e[key], 0);

    const broke = new Set(recordBreakers(all));
    const last = all.at(-1);
    let nextRound = null;
    if (last) {
      const target = [50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 750, 800, 900, 1000, 1250, 1500]
        .find((n) => n > last.number);
      if (target) nextRound = { number: target, eventsAway: target - last.number };
    }

    return {
      name: history.name,
      year,
      years: [...new Set(all.map((e) => e.date.slice(0, 4)))].sort(),
      events: events.length,
      finishes: total('finishers'),
      volunteerSlots: total('volunteers'),
      averageFinishers: events.length ? Math.round(total('finishers') / events.length) : 0,
      averageVolunteers: events.length ? Math.round(total('volunteers') / events.length) : 0,
      biggest: record(events, 'finishers'),
      allTimeBiggest: record(all, 'finishers'),
      fastestMale: fastest(events, 'maleTime'),
      fastestFemale: fastest(events, 'femaleTime'),
      first: all[0] ?? null,
      latest: last ?? null,
      nextRound,
      series: events.map((e) => ({ number: e.number, date: e.date, finishers: e.finishers, volunteers: e.volunteers, record: broke.has(e) })),
      km: total('finishers') * (history.juniors ? 2 : 5),
      perYear: [...new Set(all.map((e) => e.date.slice(0, 4)))].sort().map((y) => {
        const inYear = all.filter((e) => e.date.startsWith(y));
        return {
          year: y,
          events: inYear.length,
          averageFinishers: Math.round(inYear.reduce((a, e) => a + e.finishers, 0) / inYear.length),
        };
      }),
    };
  };

  // Monday-based week index, so two runs in one week (Christmas and the
  // Saturday after it) count once and consecutive Saturdays are adjacent.
  function weekIndex(isoDate) {
    const days = Math.floor(Date.UTC(...isoDate.split('-').map((n, i) => (i === 1 ? n - 1 : Number(n)))) / 86400000);
    // 1970-01-01 was a Thursday; shift so weeks start on Monday.
    return Math.floor((days + 3) / 7);
  }

  function longestWeekStreak(dates) {
    const weeks = [...new Set(dates.map(weekIndex))].sort((a, b) => a - b);
    let best = 0;
    let current = 0;
    weeks.forEach((w, i) => {
      current = i > 0 && w === weeks[i - 1] + 1 ? current + 1 : 1;
      best = Math.max(best, current);
    });
    return best;
  }

  // A runner's year, from their own /all/ page. Runs are in date order.
  PES.athleteYearStats = function athleteYearStats(runs, year) {
    const y = String(year);
    const bestAtEvent = {};
    const seenEvents = new Set();
    const inYear = [];

    runs.forEach((run, index) => {
      const isNewEvent = !seenEvents.has(run.slug);
      const previousBest = bestAtEvent[run.slug];
      const coursePB = previousBest !== undefined && run.time < previousBest;
      if (run.date.startsWith(y)) {
        inYear.push({ ...run, overallCount: index + 1, isNewEvent, coursePB });
      }
      seenEvents.add(run.slug);
      bestAtEvent[run.slug] = Math.min(previousBest ?? Infinity, run.time);
    });

    const byEvent = {};
    for (const run of inYear) byEvent[run.slug] = { event: run.event, count: (byEvent[run.slug]?.count ?? 0) + 1 };
    const favourite = Object.values(byEvent).sort((a, b) => b.count - a.count)[0] ?? null;

    const fastest = inYear.reduce((best, r) => (r.time < (best?.time ?? Infinity) ? r : best), null);
    const bestGrade = inYear.reduce((best, r) => ((r.ageGrade ?? 0) > (best?.ageGrade ?? 0) ? r : best), null);
    const months = Array(12).fill(0);
    for (const run of inYear) months[Number(run.date.slice(5, 7)) - 1] += 1;

    const previousYearCount = runs.filter((r) => r.date.startsWith(String(Number(y) - 1))).length;
    const yearMilestones = runs.length > 0 && runs.every((r) => r.juniors)
      ? PES.JUNIOR_MILESTONES
      : PES.RUN_MILESTONES.filter((m) => m !== 10);
    const milestones = yearMilestones.filter((m) => inYear.some((r) => r.overallCount === m));

    return {
      year: y,
      years: [...new Set(runs.map((r) => r.date.slice(0, 4)))].sort(),
      runs: inYear.length,
      previousYearRuns: previousYearCount,
      events: Object.keys(byEvent).length,
      newEvents: inYear.filter((r) => r.isNewEvent).length,
      coursePBs: inYear.filter((r) => r.coursePB).length,
      km: inYear.reduce((a, r) => a + (r.juniors ? 2 : 5), 0),
      fastest: fastest ? { time: fastest.time, event: fastest.event, date: fastest.date } : null,
      medianTime: inYear.length ? PES.median(inYear.map((r) => r.time)) : null,
      bestAgeGrade: bestGrade?.ageGrade ? { ageGrade: bestGrade.ageGrade, event: bestGrade.event } : null,
      favourite,
      months,
      longestStreak: longestWeekStreak(inYear.map((r) => r.date)),
      milestones,
      totalRuns: runs.length,
    };
  };

  // Median of each run and the (up to) `size - 1` runs before it; null until
  // there are three to go on, so one odd first run doesn't set the line.
  function rollingMedian(values, size) {
    return values.map((v, i) => {
      if (v === null) return null;
      const window = values.slice(Math.max(0, i - size + 1), i + 1).filter((x) => x !== null);
      return window.length >= 3 ? PES.median(window) : null;
    });
  }

  function quartiles(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (q) => {
      const pos = (sorted.length - 1) * q;
      const lo = Math.floor(pos);
      return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (pos - lo);
    };
    return { q1: at(0.25), q3: at(0.75) };
  }

  // How far the chart's axis should reach before a run counts as an outlier
  // (a walk, pacing, a buggy): far enough to keep ordinary bad days in view.
  function outlierLimit(values, direction) {
    if (values.length < 4) return direction > 0 ? Math.max(...values) : Math.min(...values);
    const { q1, q3 } = quartiles(values);
    const reach = 3 * Math.max(q3 - q1, 1);
    return direction > 0
      ? Math.min(Math.max(...values), q3 + reach)
      : Math.max(Math.min(...values), q1 - reach);
  }

  // One line of news from someone's runs at one event, best first. A slower
  // spell is never the news.
  function runsHeadline(marked, { coursePBs, started, recent }) {
    const n = (v) => v.toLocaleString('en-GB');
    if (marked.length > 1 && marked.at(-1).coursePB) return 'My latest run here was my fastest';
    if (marked.length % 50 === 0) return `My ${ordinal(marked.length)} run here`;
    if (marked.length >= 10 && started - recent >= 30) return `${PES.formatTime(started - recent)} faster than when I started`;
    if (coursePBs >= 5) return `${n(coursePBs)} course PBs`;
    return `${n(marked.length)} ${marked.length === 1 ? 'run' : 'runs'} since ${PES.formatDate(marked[0].date, { month: true })}`;
  }

  // One runner at one event, from /<event>/parkrunner/<id>/. Runs are in date
  // order. A course PB is a run faster than every earlier run here, which is
  // how parkrun marks them; the first run sets the bar and isn't counted.
  PES.ROLLING_RUNS = 5;
  PES.eventRunnerStats = function eventRunnerStats(runs) {
    if (runs.length === 0) return null;

    let best = Infinity;
    const marked = runs.map((run, i) => {
      const coursePB = i > 0 && run.time < best;
      best = Math.min(best, run.time);
      return { ...run, coursePB };
    });

    const times = marked.map((r) => r.time);
    const grades = marked.map((r) => r.ageGrade);
    const knownGrades = grades.filter((g) => g !== null);
    const rollingTime = rollingMedian(times, PES.ROLLING_RUNS);
    const rollingGrade = rollingMedian(grades, PES.ROLLING_RUNS);

    const fastest = marked.reduce((a, r) => (r.time < a.time ? r : a));
    const bestGrade = marked.reduce((a, r) => ((r.ageGrade ?? 0) > (a?.ageGrade ?? 0) ? r : a), null);
    const pbs = marked.filter((r) => r.coursePB);

    const byYear = {};
    for (const r of marked) {
      const year = r.date.slice(0, 4);
      const y = byYear[year] ?? (byYear[year] = { year, runs: 0, bestTime: Infinity, bestAgeGrade: null });
      y.runs += 1;
      y.bestTime = Math.min(y.bestTime, r.time);
      if (r.ageGrade !== null) y.bestAgeGrade = Math.max(y.bestAgeGrade ?? 0, r.ageGrade);
    }

    const recent = marked.slice(-PES.ROLLING_RUNS);
    const timeLimit = outlierLimit(times, 1);
    const recentMedianTime = PES.median(recent.map((r) => r.time));
    return {
      headline: runsHeadline(marked, {
        coursePBs: pbs.length,
        started: PES.median(times.slice(0, PES.ROLLING_RUNS)),
        recent: recentMedianTime,
      }),
      runs: marked.length,
      first: marked[0].date,
      last: marked.at(-1).date,
      fastest: { time: fastest.time, date: fastest.date },
      medianTime: PES.median(times),
      recentMedianTime,
      recentRuns: recent.length,
      bestAgeGrade: bestGrade?.ageGrade ? { ageGrade: bestGrade.ageGrade, date: bestGrade.date } : null,
      medianAgeGrade: knownGrades.length ? PES.median(knownGrades) : null,
      coursePBs: pbs.length,
      latestPB: pbs.at(-1)?.date ?? null,
      series: marked.map((r, i) => ({
        date: r.date,
        time: r.time,
        ageGrade: r.ageGrade,
        coursePB: r.coursePB,
        rollingTime: rollingTime[i],
        rollingAgeGrade: rollingGrade[i],
      })),
      // Axis limits that leave outliers drawn at the edge rather than
      // squashing everyone else's runs into a thin band.
      timeLimit,
      ageGradeLimit: knownGrades.length ? outlierLimit(knownGrades, -1) : null,
      years: Object.values(byYear).sort((a, b) => a.year.localeCompare(b.year)),
      // The histogram leaves outliers out too, rather than stretching its
      // axis by ten empty minutes for one walk.
      profile: finishTimeProfile(marked.filter((r) => r.time <= timeLimit).map((r) => ({ time: r.time, gender: 'unknown' }))),
      slowOutliers: marked.filter((r) => r.time > timeLimit).length,
    };
  };
  // ---- Posters ---------------------------------------------------------------

  // Rings need about two years of events; one part-year draws a lopsided blob.
  const RING_DAYS = 700;
  const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

  // Does this event have enough history for tree rings?
  PES.hasRings = function hasRings({ events }) {
    return events.length > 1 && dayNumber(events.at(-1).date) - dayNumber(events[0].date) >= RING_DAYS;
  };

  // One line of news from an event's history, best first. `latest` is false when
  // the poster stops at an earlier year, so it never claims a record since broken.
  function historyHeadline(events, perYear, latest) {
    const n = (v) => v.toLocaleString('en-GB');
    const last = perYear.at(-1);
    const byCrowd = [...events].sort((a, b) => b.finishers - a.finishers);
    const inLast = (e) => e.date.startsWith(last.year);
    const clear = (i) => byCrowd[i] && byCrowd[i].finishers > (byCrowd[i + 1]?.finishers ?? 0);
    const since = `${n(events.length)} events since ${PES.formatDate(events[0].date, { month: true })}`;

    if (perYear.length === 1) return since; // a first year has nothing to beat
    if (byCrowd.length > 3 && clear(2) && byCrowd.slice(0, 3).every(inLast)) {
      return latest
        ? `Our three biggest crowds ever all came in ${last.year}`
        : `Our three biggest crowds to that point came in ${last.year}`;
    }
    if (clear(0) && inLast(byCrowd[0])) {
      return latest
        ? `${last.year} brought our biggest crowd ever: ${n(byCrowd[0].finishers)}`
        : `${last.year} brought our biggest crowd to that point`;
    }
    if (clear(0) && byCrowd[0].number === 1) return latest ? 'Event #1 is still our busiest' : 'Event #1 was still our busiest';
    if (perYear.every((y) => y === last || y.finishes < last.finishes)) {
      return latest ? `Our busiest year yet: ${last.year}` : `Our busiest year to that point: ${last.year}`;
    }
    return since;
  }

  // An event's life for the tree rings: all of it, or up to the end of a year,
  // or up to one of `history.events`.
  PES.ringStats = function ringStats(history, until = null) {
    const events = until?.date
      ? history.events.slice(0, history.events.indexOf(until) + 1)
      : history.events.filter((e) => !until || e.date.slice(0, 4) <= String(until));
    const latest = events.length === history.events.length;

    const byYear = new Map();
    for (const e of events) {
      const y = e.date.slice(0, 4);
      const row = byYear.get(y) ?? { year: y, events: 0, finishes: 0, biggest: 0 };
      row.events += 1;
      row.finishes += e.finishers;
      row.biggest = Math.max(row.biggest, e.finishers);
      byYear.set(y, row);
    }
    const perYear = [...byYear.values()].map((y) => ({ ...y, average: Math.round(y.finishes / y.events) }));

    // The longest break of six months or more, such as Covid.
    // Breaks of eight weeks or more between events: Covid, a closed park, winter.
    const gaps = [];
    for (let i = 1; i < events.length; i += 1) {
      const weeks = Math.floor((dayNumber(events[i].date) - dayNumber(events[i - 1].date)) / 7);
      if (weeks >= 8) gaps.push({ weeks, from: events[i - 1].date, to: events[i].date });
    }

    const records = recordBreakers(events).map((e) => ({ number: e.number, date: e.date, finishers: e.finishers }));
    const top = records.at(-1) ?? events[0];
    const last = perYear.at(-1);
    const finishes = perYear.reduce((a, y) => a + y.finishes, 0);
    // All time has a story of its own: how far everyone went between them.
    const distance = until ? null : PES.distanceWords(finishes * (history.juniors ? 2 : 5));
    return {
      name: history.name,
      allTime: !until,
      year: last.year,
      latest,
      events: events.map((e) => ({ date: e.date, finishers: e.finishers })),
      perYear,
      gaps,
      // Set when the last ring isn't a whole year: still being run, or cut short.
      stopsAt: events.at(-1).date.slice(5) < '12-17' ? events.at(-1).date : null,
      records,
      record: { date: top.date, finishers: top.finishers },
      finishes,
      headline: distance ? `Together, ${distance}` : historyHeadline(events, perYear, latest),
    };
  };

  // One line of news from a runner's year, best first.
  function saturdaysHeadline(y, { home, awayDays, only }) {
    const n = (v) => v.toLocaleString('en-GB');
    if (y.milestones.length) return `The year I reached ${n(Math.max(...y.milestones))} parkruns`;
    if (y.longestStreak >= 10) return `${n(y.longestStreak)} weeks in a row`;
    if (y.newEvents >= 5) return `${n(y.newEvents)} places for the first time`;
    if (y.coursePBs >= 5) return `${n(y.coursePBs)} course PBs`;
    if (y.runs === 1) return `My one parkrun was at ${only}`;
    if (y.events === 1) return `All ${n(y.runs)} were at ${only}`;
    if (!home) return `${n(y.runs)} parkruns, never the same place twice`;
    return `Mostly at ${home}, with ${n(awayDays)} away ${awayDays === 1 ? 'day' : 'days'}`;
  }

  // Every parkrun day in a runner's year. `kind` is 'home' (the parkrun they
  // went to most that year), 'new' (their first ever visit) or 'before'. Days
  // without a run are Saturdays, or Sundays for someone who only did juniors,
  // from their first ever run until `today`. They may have volunteered that day,
  // which this page doesn't show, so nothing here calls a day missed.
  PES.saturdayStats = function saturdayStats(runs, year, today = new Date()) {
    const y = PES.athleteYearStats(runs, year);
    const home = y.favourite && y.favourite.count > 1 ? y.favourite.event : null;
    const best = {};
    const days = [];
    for (const run of runs) {
      const isNew = best[run.slug] === undefined;
      const coursePB = !isNew && run.time < best[run.slug];
      best[run.slug] = Math.min(best[run.slug] ?? Infinity, run.time);
      if (!run.date.startsWith(y.year)) continue;
      const kind = isNew ? 'new' : run.event === home ? 'home' : 'before';
      days.push({ date: run.date, run: { event: run.event, time: run.time, coursePB, kind } });
    }

    const juniorsOnly = days.length > 0 && runs.filter((r) => r.date.startsWith(y.year)).every((r) => r.juniors);
    const weekday = juniorsOnly ? 0 : 6;
    const ran = new Set(days.map((d) => d.date));
    const pad = (v) => String(v).padStart(2, '0');
    const now = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    for (let d = Date.UTC(Number(y.year), 0, 1); d < Date.UTC(Number(y.year) + 1, 0, 1); d += 86400000) {
      const date = new Date(d).toISOString().slice(0, 10);
      if (new Date(d).getUTCDay() !== weekday || ran.has(date) || date > now || date < (runs[0]?.date ?? '')) continue;
      days.push({ date, run: null });
    }
    days.sort((a, b) => a.date.localeCompare(b.date));

    const done = days.filter((d) => d.run).map((d) => d.run);
    const count = (test) => done.filter(test).length;
    const awayDays = home ? count((r) => r.event !== home) : 0;
    return {
      year: y.year,
      headline: done.length ? saturdaysHeadline(y, { home, awayDays, only: done[0].event }) : '',
      juniorsOnly,
      months: Array.from({ length: 12 }, (_, m) => days.filter((d) => Number(d.date.slice(5, 7)) === m + 1)),
      runs: done.length,
      places: y.events,
      home,
      atHome: home ? count((r) => r.event === home) : 0,
      awayDays,
      kinds: { home: count((r) => r.kind === 'home'), new: count((r) => r.kind === 'new'), before: count((r) => r.kind === 'before') },
      coursePBs: count((r) => r.coursePB),
      totalTime: done.reduce((a, r) => a + r.time, 0),
    };
  };

  // Who wears which vest. Someone with several roles gets the first that fits.
  // Pages that only give a head count come out as all ordinary volunteers.
  PES.vestCounts = function vestCounts(data) {
    const counts = { rd: 0, volunteer: 0, parkwalker: 0, tail: 0 };
    for (const { roles } of data.volunteers) {
      const has = (pattern) => roles.some((r) => pattern.test(r));
      if (has(/^run director/i)) counts.rd += 1;
      else if (has(/^tail ?walker/i)) counts.tail += 1;
      else if (has(/^park ?walker/i)) counts.parkwalker += 1;
      else counts.volunteer += 1;
    }
    if (data.volunteers.length === 0) counts.volunteer = data.volunteerCount;
    return counts;
  };

  const ordinal = (v) => {
    const ending = v % 100 > 10 && v % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] ?? 'th';
    return `${v.toLocaleString('en-GB')}${ending}`;
  };

  // The two days parkrun adds to its Saturdays, written the same whichever way
  // round a site puts the day and month.
  function specialDay(date) {
    const [a, b] = (String(date).match(/\d+/g) ?? []).map(Number).filter((v) => v < 32);
    if (Math.max(a, b) === 25 && Math.min(a, b) === 12) return 'Christmas Day';
    return a === 1 && b === 1 ? 'New Year’s Day' : null;
  }

  // One line of news from a results page, best first. Counts only.
  function crowdHeadline(s) {
    const n = (v) => v.toLocaleString('en-GB');
    const day = specialDay(s.event.date);
    if (day) return `${n(s.participants)} of us on ${day}`;

    const number = PES.toInt(s.event.number);
    if (number && number % 50 === 0) return `Our ${ordinal(number)} event`;

    const topOf = (map) => Object.keys(map).map(Number).filter((m) => m >= 100 && map[m] > 0).sort((a, b) => b - a)[0] ?? 0;
    const runClub = topOf(s.runMilestones);
    const volClub = topOf(s.volunteerMilestones);
    if (runClub || volClub) {
      if (volClub > runClub) {
        const count = s.volunteerMilestones[volClub];
        return `${count === 1 ? 'Someone' : `${n(count)} people`} reached ${n(volClub)} volunteer credits`;
      }
      const count = s.runMilestones[runClub];
      return `${count === 1 ? 'Someone' : `${n(count)} people`} reached ${n(runClub)} parkruns`;
    }
    if (s.first.anywhere >= 10) return `${n(s.first.anywhere)} people completed their first ever parkrun`;

    const oneIn = Math.round(s.participants / s.pb.total);
    if (oneIn >= 2 && oneIn <= 10) return `About 1 in ${oneIn} achieved a personal best`;
    if (s.volunteers.count) return `${n(s.volunteers.count)} ${s.volunteers.count === 1 ? 'volunteer' : 'volunteers'} made it happen`;
    return `${n(s.participants)} of us, out together`;
  }

  // The same for one runner's own morning, from personalStats.
  function myHeadline(p) {
    const club = hitsRunMilestone(p, p.runs, p.event.juniors) ? `my ${ordinal(p.runs)} parkrun` : null;
    if (p.pb?.kind === 'new') return `A new PB${club ? `, at ${club}` : ''}`;
    if (club) return club.replace('my', 'My');
    if (p.pb?.kind === 'first') return p.runs === 1 ? 'My first ever parkrun' : 'My first time here';
    if (p.runsToNext === 1) return `One parkrun from my ${p.event.juniors ? 'next wristband' : `${p.nextMilestone.toLocaleString('en-GB')} club`}`;
    return `One of ${p.finishers.toLocaleString('en-GB')} on the day`;
  }

  // Everyone who finished, for the crowd pictures. Times and flags only.
  PES.crowdStats = function crowdStats(data, athleteId = null) {
    const kindOf = (f) => (!f.hasName ? 'unknown' : f.newPB ? 'pb' : f.firstTimer ? 'first' : 'rest');
    const milestoneOf = (f) => (f.hasName && f.runs !== null && hitsRunMilestone(f, f.runs, data.event.juniors) ? f.runs : null);
    const grades = data.finishers.filter((f) => f.hasName && f.ageGrade !== null).map((f) => f.ageGrade);
    const topAgeGrade = grades.length ? Math.max(...grades) : null;
    const crowd = inPlace(data.finishers)
      .map((f) => ({
        time: f.time,
        kind: kindOf(f),
        milestone: milestoneOf(f),
        me: Boolean(athleteId) && f.athleteId === String(athleteId),
        position: f.position,
        nextMilestone: f.hasName && f.runs !== null ? PES.nextMilestone(f.runs, data.event.juniors) : null,
        firstEver: f.hasName && f.firstTimer && f.runs === 1,
        runs: f.hasName ? f.runs : null,
        ageGroup: f.hasName ? f.ageGroup : null,
        ageGrade: f.hasName ? f.ageGrade : null,
        topAgeGrade: f.hasName && topAgeGrade !== null && f.ageGrade === topAgeGrade,
      }))
      .sort((a, b) => a.time - b.time);
    const byMinute = new Map();
    for (const { time } of crowd) byMinute.set(Math.floor(time / 60), (byMinute.get(Math.floor(time / 60)) ?? 0) + 1);
    const [minute, total] = [...byMinute].reduce((best, next) => (next[1] > best[1] ? next : best), [null, 0]);
    const me = athleteId ? PES.personalStats(data, athleteId) : null;
    return {
      event: data.event,
      headline: me ? myHeadline(me) : crowdHeadline(PES.resultsStats(data)),
      crowd,
      finishers: data.finishers.length,
      pbs: crowd.filter((f) => f.kind === 'pb').length,
      firstTimers: crowd.filter((f) => f.kind === 'first').length,
      milestones: crowd.filter((f) => f.milestone !== null).length,
      noBarcode: crowd.filter((f) => f.kind === 'unknown').length,
      median: PES.median(data.finishers.map((f) => f.time).filter((t) => t !== null)),
      peak: total ? { minute, total } : null,
      vests: PES.vestCounts(data),
      volunteers: data.volunteerCount,
      km: data.finishers.length * (data.event.juniors ? 2 : 5),
      me,
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
