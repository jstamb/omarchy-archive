import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedText } from '../../src/lib/linked-text.mjs';

test('summary links preserve UTF-16 offsets, punctuation, case and literal markup', () => {
  const summary = '🚀 Try Hyprland, then configure Waybar. <b> & "more"';
  const parts = linkedText({ id: 'intro', summary }, [
    [summary.indexOf('Hyprland'), 'Hyprland', 'hyprland'],
    [summary.indexOf('Waybar'), 'Waybar', 'waybar-setup'],
  ]);
  assert.deepEqual(parts, [
    { text: '🚀 Try ' },
    { text: 'Hyprland', targetId: 'hyprland' },
    { text: ', then configure ' },
    { text: 'Waybar', targetId: 'waybar-setup' },
    { text: '. <b> & "more"' },
  ]);
  assert.equal(parts.map((part) => part.text).join(''), summary);
});

test('missing, stale, unsafe or self-referential matches leave the live summary alone', () => {
  const post = { id: 'intro', summary: 'Secure Boot' };
  assert.deepEqual(linkedText({ ...post, summary: null }), []);
  assert.deepEqual(linkedText(post), [{ text: post.summary }]);
  assert.deepEqual(linkedText(post, [
    [0, 'Secure Boot', 'intro'],
    [0, 'Secure Boot', '../admin'],
    [0, 'Secure Boot', 'https://example.org/'],
    [1, 'Secure Boot', 'stale-offset'],
    [0, 'secure boot', 'stale-text'],
  ]), [{ text: post.summary }]);
});

test('overlaps and repeated targets cannot duplicate or drop any text', () => {
  const summary = 'Secure Boot and TPM';
  assert.deepEqual(linkedText({ id: 'intro', summary }, [
    [0, 'Secure Boot', 'setup-guide'],
    [7, 'Boot', 'another-guide'],
    [16, 'TPM', 'setup-guide'],
  ]), [{ text: 'Secure Boot', targetId: 'setup-guide' }, { text: ' and TPM' }]);
});
