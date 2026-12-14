/**
 * ASK EDFL citations -> Library links. December 14, 2026.
 *
 * The answer cites sections in square brackets, "[RB 5.17]" or
 * "[Guide 3.2, RB 5.4]". Each one becomes a link to the Library's stable anchor
 * (lib/library.js: "5.17" -> #s-5-17). "Guide" is the App User Guide
 * (how-to.md, v3.0 numbering); "HT" is accepted as the older name for it. A bracket that is
 * not wholly citations stays text. Pure: no React, no fs, so it is tested.
 *
 * Returns an array of parts: { text } or { cite, href }.
 */
const DOC = { RB: 'rule-book', Guide: 'how-to', HT: 'how-to' };
const ONE = /^(RB|Guide|HT)\s+(\d+(?:\.\d+)*)$/;

export function citationHref(tag, num) {
  return '/library/' + DOC[tag] + '#s-' + num.replace(/\./g, '-');
}

export function splitCitations(answer) {
  const out = [];
  const re = /\[([^\[\]]{1,80})\]/g;
  let last = 0;
  let m;
  const text = String(answer || '');
  while ((m = re.exec(text))) {
    const pieces = m[1].split(/\s*[,;]\s*/);
    const cites = pieces.map(function (p) {
      return ONE.exec(p.trim());
    });
    if (!cites.every(Boolean)) continue;
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    cites.forEach(function (c, i) {
      if (i > 0) out.push({ text: ' ' });
      out.push({ cite: c[1] + ' ' + c[2], href: citationHref(c[1], c[2]) });
    });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
