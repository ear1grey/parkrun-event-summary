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

  // Fastest, median and slowest times, plus the per-minute profile and its
  // busiest minute. Shared by the results card and the club card.
  PES.timesSummary = function timesSummary(finishers) {
    const times = finishers.map((f) => f.time).filter((t) => t !== null);
    const profile = finishTimeProfile(finishers);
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
    for (const v of volunteers) {
      if (v.credits in volunteerMilestones) volunteerMilestones[v.credits] += 1;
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
      },
      averageAge: ageCount ? Math.round(ageTotal / ageCount) : null,
      topAgeGrade: ageGrades.length ? Math.max(...ageGrades) : null,
      distanceKm: finishers.length * (juniors ? 2 : 5),
      times: PES.timesSummary(finishers),
      ageProfile: ageProfile(finishers),
      volunteers: {
        count: data.volunteerCount,
        roles: roles.size,
        firstTime: volunteers.filter((v) => v.credits === 1).length,
        ranToday: volunteers.filter((v) => v.ranToday).length,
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

  // Summary of an event's history for one year, or for all time when year is null.
  PES.historyStats = function historyStats(history, year) {
    const all = history.events;
    const events = year ? all.filter((e) => e.date.startsWith(String(year))) : all;
    const record = (list, key) => list.reduce((best, e) => (e[key] > (best?.[key] ?? -1) ? e : best), null);
    const fastest = (list, key) => list.filter((e) => e[key]).reduce((best, e) => (e[key] < (best?.[key] ?? Infinity) ? e : best), null);
    const total = (key) => events.reduce((a, e) => a + e[key], 0);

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
      series: events.map((e) => ({ number: e.number, date: e.date, finishers: e.finishers, volunteers: e.volunteers })),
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
    const milestones = PES.RUN_MILESTONES.filter((m) => m !== 10)
      .filter((m) => inYear.some((r) => r.overallCount === m));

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
    return {
      runs: marked.length,
      first: marked[0].date,
      last: marked.at(-1).date,
      fastest: { time: fastest.time, date: fastest.date },
      medianTime: PES.median(times),
      recentMedianTime: PES.median(recent.map((r) => r.time)),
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
})(typeof globalThis !== 'undefined' ? globalThis : self);
