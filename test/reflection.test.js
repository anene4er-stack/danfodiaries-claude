import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUT_SHORT_NOTE, LENGTH_GUIDE, REFLECTION_MAX_TOKENS, reflectionText } from '../src/reflection.js';
import { buildCompensationUserPrompt } from '../src/compensation/prompt.js';

test('a complete reflection is returned as written', () => {
  const text = reflectionText({ stop_reason: 'end_turn', content: [{ type: 'text', text: '## One\n\nDone.' }] });
  assert.equal(text, '## One\n\nDone.');
});

test('a reflection cut off by the length limit drops the unfinished part and says so', () => {
  const text = reflectionText({
    stop_reason: 'max_tokens',
    content: [{ type: 'text', text: '## Noise or Signal\n\nA full paragraph.\n\n## The Mirror Aud' }],
  });
  assert.ok(!text.includes('Mirror Aud'));
  assert.ok(text.startsWith('## Noise or Signal\n\nA full paragraph.'));
  assert.ok(text.endsWith(CUT_SHORT_NOTE));
});

test('reflection prompts ask for a length that fits the token limit', () => {
  assert.ok(REFLECTION_MAX_TOKENS >= 2000);
  assert.ok(buildCompensationUserPrompt({ content: 'x' }).endsWith(LENGTH_GUIDE));
});
