import test from 'node:test';
import assert from 'node:assert/strict';
import { planUpload, MAX_VIDEO_BYTES } from '../src/upload.js';

test('files up to 64 MB go as one chunk', () => {
  assert.deepEqual(planUpload(52_008_154), { video_size: 52_008_154, chunk_size: 52_008_154, total_chunk_count: 1,
    parts: [{ content_length: 52_008_154, content_range: 'bytes 0-52008153/52008154' }] });
});

test('larger files follow TikTok chunk rules and cover every byte once', () => {
  for (const size of [64_000_001, 100_000_000, 32 * 1024 * 1024 * 3, 1_234_567_891, MAX_VIDEO_BYTES]) {
    const plan = planUpload(size);
    assert.equal(plan.total_chunk_count, Math.floor(size / plan.chunk_size));
    assert.equal(plan.parts.length, plan.total_chunk_count);
    let next = 0;
    plan.parts.forEach((part, i) => {
      const [, start, end, total] = part.content_range.match(/^bytes (\d+)-(\d+)\/(\d+)$/)!.map(Number);
      assert.equal(start, next);
      assert.equal(end! - start! + 1, part.content_length);
      assert.equal(total, size);
      assert.ok(part.content_length >= 5_000_000);
      assert.ok(part.content_length <= (i === plan.parts.length - 1 ? 128_000_000 : 64_000_000));
      next = end! + 1;
    });
    assert.equal(next, size);
  }
});

test('invalid sizes are rejected', () => {
  for (const size of [0, -1, 1.5, NaN, MAX_VIDEO_BYTES + 1]) assert.throws(() => planUpload(size));
});
