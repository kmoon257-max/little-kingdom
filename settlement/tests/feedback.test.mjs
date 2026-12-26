import assert from 'node:assert/strict';
import test from 'node:test';
import { FEEDBACK_KEY, createRecord, readFeedback, formatFeedback } from '../feedback.js';
import { SAVE_KEY } from '../storage.js';

const sample = { id:'a', textId:'hero.guidance', region:'정착지 전경', original:'첫 겨울을 준비하세요.', context:{ version:'v0.2.1', season:'1년차 봄', turn:0, work:'farm', households:3, food:10, fields:4, homes:3 }, note:'  겨울 식량을 준비하세요.  ', createdAt:'2026-12-26T00:00:00.000Z' };

test('feedback storage is separate from game save and round-trips context', () => {
  assert.notEqual(FEEDBACK_KEY, SAVE_KEY);
  const record = createRecord(sample);
  assert.equal(record.note, '겨울 식량을 준비하세요.');
  assert.deepEqual(readFeedback(JSON.stringify([record])), [record]);
  assert.deepEqual(readFeedback(null), []);
});

test('copy includes original, location, game version, time, context and feedback', () => {
  const text = formatFeedback([createRecord(sample)]);
  for (const expected of ['hero.guidance','정착지 전경','v0.2.1','1년차 봄','비축 식량 10','첫 겨울을 준비하세요.','겨울 식량을 준비하세요.']) assert.ok(text.includes(expected));
});

test('invalid feedback is rejected instead of silently replacing it', () => {
  assert.throws(() => readFeedback('{'));
  assert.throws(() => readFeedback('{}'));
  assert.throws(() => createRecord({...sample, note:'  '}));
  assert.throws(() => createRecord({...sample, note:'a'.repeat(4001)}));
  assert.throws(() => readFeedback(JSON.stringify([sample,sample])));
});
