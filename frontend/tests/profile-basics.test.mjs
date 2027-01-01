import test from 'node:test';
import assert from 'node:assert/strict';
import { basics, deviceZone, localDate, zoneChoices } from '../src/lib/profileBasics.ts';

test('starting with no personal facts sends only the selected time zone', () => {
  assert.deepEqual(basics('UTC', '   ', ''), { timezone: 'UTC' });
  assert.deepEqual(basics('UTC', ' Example ', ''), { timezone: 'UTC', current_city: 'Example' });
  assert.deepEqual(basics('UTC', '', '2000-01-01'), { timezone: 'UTC', birth_date: '2000-01-01' });
});

test('time zone choices preserve the stored value and support the device and UTC', () => {
  const zones = zoneChoices('America/Bogota');
  assert.equal(zones[0], 'America/Bogota');
  assert.ok(zones.includes(deviceZone()));
  assert.ok(zones.includes('UTC'));
  assert.equal(zones.length, new Set(zones).size);
  assert.equal(localDate('UTC'), new Date().toISOString().slice(0, 10));
});
