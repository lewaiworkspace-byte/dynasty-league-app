'use client';

import { useState } from 'react';
import { askEdflAction } from '../app/settings/help/actions';
import { splitCitations } from '../lib/askCitations';

/**
 * ASK EDFL -- the AI search box at the top of Settings > Help and feedback.
 * December 14, 2026. The answer is drawn as text; each "[RB 5.17]" citation
 * becomes a link to that section of the Library. Nothing here decides a rule:
 * the line under every answer sends the owner to the cited text.
 */
const MAX = 500;

export default function AskEdflBox() {
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);

  async function ask(e) {
    e.preventDefault();
    const question = q.trim();
    if (busy || !question) return;
    setBusy(true);
    setRes(null);
    setAsked(question);
    const r = await askEdflAction(question).catch(function () {
      return { ok: false, message: 'No answer could be fetched. Check your connection and try again.' };
    });
    setBusy(false);
    setRes(r || { ok: false, message: 'No answer could be fetched.' });
  }

  return (
    <div className="ask-edfl">
      <form className="ask-form" onSubmit={ask} role="search">
        <label className="ntf-field-label" htmlFor="ask-edfl-q">
          Ask about the rules or the app
        </label>
        <div className="ask-row">
          <input
            id="ask-edfl-q"
            type="search"
            className="ntf-input ask-input"
            placeholder="e.g. When can I cut a player without dead cap?"
            maxLength={MAX}
            value={q}
            enterKeyHint="search"
            onChange={function (e) {
              setQ(e.target.value);
            }}
          />
          <button type="submit" className="btn" disabled={busy || !q.trim()}>
            {busy ? 'Asking…' : 'Ask'}
          </button>
        </div>
      </form>

      {busy ? (
        <p className="ask-wait" role="status">
          Reading the Rule Book and the User Guide…
        </p>
      ) : null}

      {res && !busy ? (
        res.ok ? (
          <div className="ask-answer" role="status">
            <div className="ask-q">{asked}</div>
            <div className="ask-body">
              {splitCitations(res.answer).map(function (p, i) {
                return p.href ? (
                  <a className="ask-cite" href={p.href} key={i}>
                    {p.cite}
                  </a>
                ) : (
                  <span key={i}>{p.text}</span>
                );
              })}
              {res.cut ? <span> …</span> : null}
            </div>
            <div className="ask-foot">AI answer from the Rule Book and the User Guide. The Rule Book governs; tap a section to check it.</div>
          </div>
        ) : (
          <p className="ntf-msg ntf-msg-bad ask-msg" role="status">
            {res.message}
          </p>
        )
      ) : null}
    </div>
  );
}
