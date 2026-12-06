'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { previewTerms, makeOffer, lastOffer as sendLastOffer, faBid } from '../../app/agency/actions';
import { formatMoney } from '../../lib/formatMoney';

// THE CONTRACT SHEET for a Player Agency offer (UI test batch 46, December 5, 2026).
// Layout: the contract actions canvas, Option C (deal card over tabs), with Lewis's Dec 5 ruling:
// the talk tab comes FIRST and is titled "Negotiation". Tabs: Negotiation, Length, Money for an
// extension talk; Length and Money for a free-agency bid (its history is drawn by the page).
//
// NOTHING HERE COMPUTES MONEY OR PPV. The deal card's PPV, total and guaranteed share come back
// from edfl_agency_terms_preview() on every change; the player's answer comes back from the
// engine. The form only collects whole-dollar amounts. The GM-styles builder (canvas page
// "Contract builder") is not here yet: that look is Lewis's pick.
//
// BONUSES (Lewis, Dec 5 11:50 PM ET; UI test batch 52): each year also takes a roster bonus and,
// from year 2, an option bonus (terms keys 'roster' and 'option', the keys the engine's PPV and the
// contract writer read). Year 1 never takes an option bonus (check_option_bonus_not_year1); a
// free-agency bid takes no year-1 roster bonus (FA-14, as components/OfferForm.js). The database
// refuses either anyway; the form only agrees with it.
//
// WHERE IT STANDS (same message): the page hands in `standing`, his last stated ask and the owner's
// last offer, drawn on the Length and Money tabs so the owner never builds a counter blind.

const MAX_YEARS = 5;
const blankYear = () => ({ g: '', ng: '', rb: '', ob: '' });

function toInt(s) {
  const t = String(s == null ? '' : s).replace(/[^0-9]/g, '');
  return t === '' ? 0 : parseInt(t, 10);
}

function buildTerms(n, rows, bonus, mode) {
  return {
    signing_bonus: toInt(bonus),
    years: rows.slice(0, n).map((r, i) => {
      const y = { g: toInt(r.g), ng: toInt(r.ng) };
      const rb = i === 0 && mode === 'fa' ? 0 : toInt(r.rb);
      const ob = i === 0 ? 0 : toInt(r.ob);
      if (rb > 0) y.roster = rb;
      if (ob > 0) y.option = ob;
      return y;
    }),
  };
}

const str = (v) => (v ? String(v) : '');

export default function OfferBuilder({ mode, targetId, lastOffer, canSend, blockedNote, negotiation, standing, startTerms }) {
  const router = useRouter();
  const tabs = mode === 'talk' ? ['Negotiation', 'Length', 'Money'] : ['Length', 'Money'];
  const [tab, setTab] = useState(tabs[0]);
  const seed = startTerms && Array.isArray(startTerms.years) ? startTerms : null;
  const [n, setN] = useState(seed ? Math.min(MAX_YEARS, Math.max(1, seed.years.length)) : 2);
  const [rows, setRows] = useState(() => {
    const r = Array.from({ length: MAX_YEARS }, blankYear);
    if (seed) seed.years.slice(0, MAX_YEARS).forEach((y, i) => { r[i] = { g: str(y.g), ng: str(y.ng), rb: str(y.roster), ob: str(y.option) }; });
    return r;
  });
  const [bonus, setBonus] = useState(seed && seed.signing_bonus ? String(seed.signing_bonus) : '');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [pending, start] = useTransition();
  const seq = useRef(0);

  useEffect(() => {
    const my = ++seq.current;
    const t = setTimeout(async () => {
      const p = await previewTerms(buildTerms(n, rows, bonus, mode));
      if (my === seq.current) setPreview(p && p.ok ? p : null);
    }, 250);
    return () => clearTimeout(t);
  }, [n, rows, bonus, mode]);

  function setCell(i, k, v) {
    setRows((old) => old.map((r, j) => (j === i ? { ...r, [k]: v.replace(/[^0-9]/g, '') } : r)));
  }

  function send() {
    setResult(null);
    const terms = buildTerms(n, rows, bonus, mode);
    start(async () => {
      const r = mode === 'talk' ? await (lastOffer ? sendLastOffer : makeOffer)(targetId, terms) : await faBid(targetId, terms);
      setResult(r);
      if (r && r.ok) {
        if (mode === 'talk') setTab('Negotiation');
        router.refresh();
      }
    });
  }

  const ppv = preview ? preview.ppv : null;
  const hasMoney = preview && Number(preview.total) > 0;

  return (
    <div className="ag-sheet">
      <div className="ag-deal">
        <div className="ag-deal-ppv">{ppv == null ? '—' : ppv + ' PPV'}</div>
        <div className="ag-deal-sub">
          {n} {n === 1 ? 'year' : 'years'} · {preview ? formatMoney(preview.total) : '—'} total
          {preview ? ' · ' + preview.guaranteed_share + '% guaranteed' : ''}
        </div>
      </div>

      <div className="ag-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t}
            className={'ag-tab' + (tab === t ? ' is-on' : '')} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'Negotiation' ? <div className="ag-pane">{negotiation}</div> : null}

      {tab === 'Length' ? (
        <div className="ag-pane">
          {standing}
          <div className="ag-len" role="radiogroup" aria-label="Contract length">
            {Array.from({ length: MAX_YEARS }, (_, i) => i + 1).map((y) => (
              <button key={y} type="button" role="radio" aria-checked={n === y}
                className={'ag-len-b' + (n === y ? ' is-on' : '')} onClick={() => setN(y)}>
                <span className="ag-len-n">{y}</span>
                <span className="ag-len-l">{y === 1 ? 'year' : 'years'}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary ag-next" onClick={() => setTab('Money')}>Set the money</button>
        </div>
      ) : null}

      {tab === 'Money' ? (
        <div className="ag-pane">
          {standing}
          <div className="ag-money">
            <div className="ag-money-h">
              <span>Year</span><span>Guaranteed</span><span>Not guaranteed</span>
            </div>
            {rows.slice(0, n).map((r, i) => (
              <div key={i} className="ag-money-r">
                <span className="ag-money-y">Year {i + 1}</span>
                <label className="ag-in">
                  <span className="ag-sr">Year {i + 1} guaranteed salary</span>
                  <span aria-hidden="true">$</span>
                  <input inputMode="numeric" value={r.g} placeholder="0" onChange={(e) => setCell(i, 'g', e.target.value)} />
                </label>
                <label className="ag-in">
                  <span className="ag-sr">Year {i + 1} non-guaranteed salary</span>
                  <span aria-hidden="true">$</span>
                  <input inputMode="numeric" value={r.ng} placeholder="0" onChange={(e) => setCell(i, 'ng', e.target.value)} />
                </label>
              </div>
            ))}
            <div className="ag-money-r ag-money-sb">
              <span className="ag-money-y">Signing bonus</span>
              <label className="ag-in">
                <span className="ag-sr">Signing bonus</span>
                <span aria-hidden="true">$</span>
                <input inputMode="numeric" value={bonus} placeholder="0" onChange={(e) => setBonus(e.target.value.replace(/[^0-9]/g, ''))} />
              </label>
            </div>
          </div>

          <div className="ag-money ag-money-bon">
            <div className="ag-money-h">
              <span>Year</span><span>Roster bonus</span><span>Option bonus</span>
            </div>
            {rows.slice(0, n).map((r, i) => {
              const noRb = i === 0 && mode === 'fa';
              const noOb = i === 0;
              return (
                <div key={i} className="ag-money-r">
                  <span className="ag-money-y">Year {i + 1}</span>
                  {noRb ? <span className="ag-in-none" aria-label="No roster bonus in year 1">—</span> : (
                    <label className="ag-in">
                      <span className="ag-sr">Year {i + 1} roster bonus</span>
                      <span aria-hidden="true">$</span>
                      <input inputMode="numeric" value={r.rb} placeholder="0" onChange={(e) => setCell(i, 'rb', e.target.value)} />
                    </label>
                  )}
                  {noOb ? <span className="ag-in-none" aria-label="No option bonus in year 1">—</span> : (
                    <label className="ag-in">
                      <span className="ag-sr">Year {i + 1} option bonus</span>
                      <span aria-hidden="true">$</span>
                      <input inputMode="numeric" value={r.ob} placeholder="0" onChange={(e) => setCell(i, 'ob', e.target.value)} />
                    </label>
                  )}
                </div>
              );
            })}
            <p className="ag-money-note">Option bonuses start in year 2.</p>
          </div>
        </div>
      ) : null}

      {result && !result.ok ? <div className="kit-notice kit-notice-bad" role="alert"><div>{result.message}</div></div> : null}
      {result && result.ok && mode === 'fa' ? (
        <div className="kit-notice kit-notice-good"><div>Bid in. His reaction: {result.reaction}. Interest: {result.interest}.</div></div>
      ) : null}
      {result && result.ok && mode === 'talk' && result.signs ? (
        <div className="kit-notice kit-notice-good"><div>He signs.</div></div>
      ) : null}
      {result && result.ok && lastOffer && !result.signs ? (
        <div className="kit-notice kit-notice-bad"><div>Not enough. Talks are over.</div></div>
      ) : null}

      <div className="ag-foot">
        {canSend ? (
          <button type="button" className="btn ag-send" disabled={pending || !hasMoney} onClick={send}>
            {pending ? 'Sending…' : (mode === 'talk' ? (lastOffer ? 'Send last offer' : 'Send offer') : 'Place bid') + (ppv != null && hasMoney ? ' · ' + ppv + ' PPV' : '')}
          </button>
        ) : (
          <p className="ag-blocked">{blockedNote}</p>
        )}
      </div>
    </div>
  );
}
