// lib/askCitations.js -- Ask EDFL's "[RB 5.17]" citations become links to the
// Library's stable section anchors (lib/library.js: "5.17" -> #s-5-17,
// "Guide 3.2" -> how-to#s-3-2). A bracket that is not wholly citations stays text.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCitations, citationHref } from '../lib/askCitations.js';

describe('Ask EDFL citations', () => {
  test('Rule Book and How-To anchors', () => {
    assert.equal(citationHref('RB', '5.17'), '/library/rule-book#s-5-17');
    assert.equal(citationHref('Guide', '3.2'), '/library/how-to#s-3-2');
    assert.equal(citationHref('HT', '3.2'), '/library/how-to#s-3-2');
    assert.equal(citationHref('RB', '4'), '/library/rule-book#s-4');
  });

  test('one citation inside a sentence', () => {
    const parts = splitCitations('Cuts open in March [RB 5.4].');
    assert.deepEqual(parts, [
      { text: 'Cuts open in March ' },
      { cite: 'RB 5.4', href: '/library/rule-book#s-5-4' },
      { text: '.' },
    ]);
  });

  test('several citations in one bracket', () => {
    const parts = splitCitations('[Guide 3.2, RB 5.17; HT 1.1]');
    assert.deepEqual(parts.filter((p) => p.cite).map((p) => p.href), [
      '/library/how-to#s-3-2',
      '/library/rule-book#s-5-17',
      '/library/how-to#s-1-1',
    ]);
  });

  test('control: a bracket that is not a citation stays text', () => {
    const s = 'Pick [a team] then tap [RB five].';
    assert.deepEqual(splitCitations(s), [{ text: s }]);
  });

  test('empty answer gives no parts', () => {
    assert.deepEqual(splitCitations(''), []);
  });
});
