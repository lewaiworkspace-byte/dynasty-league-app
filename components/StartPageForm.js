'use client';

import { useState } from 'react';
import { saveStartPage } from '../app/settings/actions';

/**
 * START PAGE -- /settings/start, UI test batch 74 (December 13, 2026; Lewis:
 * each owner sets his own opening page, saved on his account; League is the
 * default). Saves on tap. The four choices mirror START_PAGES in middleware.js
 * and app/page.js; the database (save_my_start_page) is what refuses anything
 * else.
 */
const CHOICES = [
  { key: 'league', label: 'League' },
  { key: 'team', label: 'Team' },
  { key: 'matchups', label: 'Matchups' },
  { key: 'players', label: 'Players' },
];

export default function StartPageForm({ initial }) {
  const [page, setPage] = useState(initial || 'league');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(true);

  async function choose(key) {
    if (busy || key === page) return;
    const before = page;
    setPage(key);
    setBusy(true);
    setMsg(null);
    const res = await saveStartPage(key).catch(function () {
      return { ok: false, message: 'Your start page could not be saved. Check your connection and try again.' };
    });
    setBusy(false);
    if (res && res.ok) {
      setOk(true);
      setMsg('Saved. EDFL opens on ' + CHOICES.find((c) => c.key === key).label + '.');
    } else {
      setPage(before);
      setOk(false);
      setMsg((res && res.message) || 'Your start page could not be saved.');
    }
  }

  return (
    <>
      <div className="set-list" role="radiogroup" aria-label="Start page">
        {CHOICES.map(function (c) {
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={page === c.key}
              className={'set-item set-radio' + (page === c.key ? ' is-on' : '')}
              disabled={busy}
              onClick={function () {
                choose(c.key);
              }}
            >
              <span className="set-item-label">{c.label}</span>
              <span className="set-radio-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>
      {msg ? (
        <p className={ok ? 'ntf-msg ntf-msg-ok' : 'ntf-msg ntf-msg-bad'} role="status">
          {msg}
        </p>
      ) : null}
    </>
  );
}
