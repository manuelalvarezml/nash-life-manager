import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMemoryTimeline, memoryAgeOn, memoryOverlaps, parseMemoryDate } from '../src/lib/memoryTimeline.ts';

const BIRTH = '1997-09-14';
const TODAY = '2026-09-07';
const memory = (id, fields = {}) => ({
  id, timestamp: '2026-09-07 12:00:00', topic: 'Momento importante', raw_transcript: '',
  people: [], themes: [], user_verified: 0, importance_score: 8, ...fields,
});
const build = (memories, today = TODAY) => buildMemoryTimeline(memories, BIRTH, today);

test('lifetime begins at birth and uses the supplied today, not the machine clock', () => {
  const result = build([]);
  assert.equal(result.years[0].year, 1997);
  assert.equal(result.years.at(-1).year, 2026);
  assert.equal(result.years.length, 30);
  assert.equal(result.currentAge, 28);
  assert.equal(result.years[0].ageLabel, 'Menos de 1 año');
  assert.equal(result.years.at(-1).ageLabel, '28 años');
  assert.equal(memoryAgeOn('2026-09-14', BIRTH), 29);
  assert.equal(memoryAgeOn('2026-09-13', BIRTH), 28);
});

test('the exact event date wins over recording time and approximate fields', () => {
  const result = build([memory(1, { occurred_date: '2013-06-10', occurred_year_start: 2026, age_start: 28 })]);
  assert.equal(result.entries[0].start, '2013-06-10');
  assert.equal(result.entries[0].ageLabel, '15 años');
  assert.equal(result.years.find((year) => year.year === 2013).exact, 1);
  assert.equal(result.years.find((year) => year.year === 2026).count, 0);
});

test('age 23 covers two calendar years, beginning on September 17', () => {
  const result = build([memory(1, { age_start: 23, age_end: 23 })]);
  const entry = result.entries[0];
  assert.equal(entry.start, '2020-09-14');
  assert.equal(entry.end, '2021-09-13');
  assert.equal(entry.ageLabel, '23 años');
  assert.equal(result.ranges.length, 1);
  assert.equal(result.annualCount, 0);
  assert.equal(result.years.reduce((sum, year) => sum + year.count, 0), 0);
  assert.equal(memoryOverlaps(entry, '2020-01-01', '2020-12-31'), true);
  assert.equal(memoryOverlaps(entry, '2021-01-01', '2021-12-31'), true);
  assert.equal(memoryOverlaps(entry, '2019-01-01', '2019-12-31'), false);
});

test('real record shape: year 2020–2021 plus age 23 narrows to the birthday interval', () => {
  const result = build([memory(2, { occurred_year_start: 2020, occurred_year_end: 2021, age_start: 23, age_end: 23 })]);
  assert.equal(result.entries[0].start, '2020-09-14');
  assert.equal(result.entries[0].end, '2021-09-13');
  assert.equal(result.entries[0].ageLabel, '23 años');
  assert.equal(result.ranges.length, 1);
  assert.equal(result.approximateCount, 1);
});

test('a year-only event counts once as approximate, never as January 1', () => {
  const result = build([memory(1, { occurred_year_start: 2010 })]);
  const year = result.years.find((item) => item.year === 2010);
  assert.deepEqual({ exact: year.exact, approximate: year.approximate, count: year.count }, { exact: 0, approximate: 1, count: 1 });
  assert.equal(result.entries[0].precision, 'year');
  assert.match(result.entries[0].dateLabel, /2010.*aproximado/);
  assert.equal(result.entries[0].ageLabel, '12–13 años');
});

test('single-ended year and age fields still place memories', () => {
  const result = build([memory(1, { occurred_year_end: 2005 }), memory(2, { age_end: 3 })]);
  assert.equal(result.entries.find((entry) => entry.memory.id === 1).annualYear, 2005);
  assert.equal(result.entries.find((entry) => entry.memory.id === 2).start, '2000-09-14');
});

test('birth-year and present-year intervals are limited to the lived portion', () => {
  const result = build([memory(1, { occurred_year_start: 1997 }), memory(2, { occurred_year_start: 2026 })]);
  assert.equal(result.entries[0].start, BIRTH);
  assert.equal(result.entries[1].end, TODAY);
  assert.equal(result.annualCount, 2);
  assert.equal(result.reviewCount, 0);
});

test('birth and today exact dates are included but dates beyond the lifetime need review', () => {
  const result = build([
    memory(1, { occurred_date: BIRTH }), memory(2, { occurred_date: TODAY }),
    memory(3, { occurred_date: '1997-09-13' }), memory(4, { occurred_date: '2026-09-08' }),
    memory(5, { occurred_year_start: 1996 }), memory(6, { age_start: 29 }),
  ]);
  assert.equal(result.exactCount, 2);
  assert.equal(result.annualCount, 2);
  assert.equal(result.reviewCount, 4);
});

test('invalid dates, reversed ranges, negative ages and contradictory ages are reviewed', () => {
  const result = build([
    memory(1, { occurred_date: '2025-02-29' }), memory(2, { occurred_date: '2026-02-31' }),
    memory(3, { occurred_year_start: 2020, occurred_year_end: 2010 }),
    memory(4, { age_start: -1 }), memory(5, { occurred_year_start: 2010, age_start: 23 }),
    memory(6, { occurred_year_start: 2020, age_start: 2.5 }),
  ]);
  assert.equal(result.reviewCount, 6);
  assert.equal(result.annualCount, 0);
  assert.equal(result.ranges.length, 0);
  assert.equal(parseMemoryDate('2024-02-29')?.getUTCDate(), 29);
  assert.equal(parseMemoryDate('2024-13-01'), null);
});

test('undated records remain unplaced and recording timestamp does not invent an event date', () => {
  const result = build([memory(1)]);
  assert.equal(result.unknownCount, 1);
  assert.equal(result.entries[0].start, null);
  assert.equal(result.annualCount, 0);
});

test('scores below 7 and unscored entries cannot reappear in the timeline', () => {
  const result = build([memory(1, { importance_score: 6 }), memory(2, { importance_score: null }), memory(3, { importance_score: 7 })]);
  assert.deepEqual(result.entries.map((entry) => entry.memory.id), [3]);
});

test('life stages follow birthday boundaries and end at today', () => {
  const result = build([]);
  assert.equal(result.stages[0].start, BIRTH);
  assert.equal(result.stages[0].end, '2010-09-13');
  assert.equal(result.stages[1].start, '2010-09-14');
  assert.equal(result.stages[2].start, '2015-09-14');
  assert.equal(result.stages[3].start, '2022-09-14');
  assert.equal(result.stages.at(-1).end, TODAY);
});

test('every retained memory belongs to one count category without duplicating ranges', () => {
  const result = build([
    memory(1, { occurred_date: '2026-09-02' }), memory(2, { occurred_year_start: 2026 }),
    memory(3, { age_start: 23 }), memory(4), memory(5, { occurred_date: '1990-01-01' }),
  ]);
  assert.equal(result.entries.length, result.annualCount + result.ranges.length + result.unknownCount + result.reviewCount);
  assert.equal(result.entries.length, result.exactCount + result.approximateCount + result.unknownCount + result.reviewCount);
  assert.equal(result.years.reduce((sum, year) => sum + year.count, 0), result.annualCount);
});
