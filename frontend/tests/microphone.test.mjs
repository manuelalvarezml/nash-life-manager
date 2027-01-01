import test from 'node:test';
import assert from 'node:assert/strict';
import { acquireMicrophone, microphoneSnapshot, subscribeMicrophone } from '../src/lib/microphone.ts';
test('permission-pending note locks live, releases once and stale release cannot unlock another owner', () => {
  const states = []; const unsubscribe = subscribeMicrophone(() => states.push(microphoneSnapshot()));
  const releaseNote = acquireMicrophone('note');
  assert.equal(microphoneSnapshot(), 'note');
  assert.throws(() => acquireMicrophone('talk'));
  assert.throws(() => acquireMicrophone('note'));
  releaseNote(); releaseNote();
  const releaseTalk = acquireMicrophone('talk');
  releaseNote(); assert.equal(microphoneSnapshot(), 'talk');
  assert.throws(() => acquireMicrophone('note'));
  releaseTalk(); assert.equal(microphoneSnapshot(), null);
  unsubscribe(); assert.deepEqual(states, ['note', null, 'talk', null]);
});
