import { formatCost } from '../lib/formatMoney';

// THE DEAL CARD'S BARS -- Option C of the contract actions design (December 3,
// 2026). One stacked bar per season: the cash that season pays above it, the
// cap it charges below it (Lewis: "This needs to show cash and cap impacts, per
// year"). Drawn by the offer form and by the waiver claim sheet.
//
// IT COMPUTES NOTHING. The caller hands it rows of
//   { season, isVoid, seg: { g, ng, rb, ob, sb }, cash, cap }
// where cap may be null (then no cap line is drawn: a figure the caller does
// not have is not guessed at). Every figure is a charge, so formatCost (R-12).
// No hooks and no 'use client', so a server page can draw it too.

// Bar segment order, bottom to top, and their colours (tokens.css --pc-*).
export const DEAL_SEGMENTS = [
  { key: 'g', label: 'Guaranteed', cls: 'mk-oc-seg-gtd' },
  { key: 'ng', label: 'Non-gtd', cls: 'mk-oc-seg-non' },
  { key: 'rb', label: 'Roster', cls: 'mk-oc-seg-rost' },
  { key: 'ob', label: 'Option', cls: 'mk-oc-seg-opt' },
  { key: 'sb', label: 'Signing', cls: 'mk-oc-seg-sign' },
];

// Every bar is scaled against the biggest season's cash, so a reader compares
// seasons by height.
export default function DealBars(props) {
  const rows = props.rows || [];
  const max = Math.max.apply(null, [1].concat(rows.map(function (r) { return r.cash; })));
  const h = props.height || 92;
  return (
    <div className={'mk-oc-bars' + (props.mini ? ' is-mini' : '')}>
      {rows.map(function (r) {
        return (
          <div className="mk-oc-bar" key={r.season}>
            <span className="mk-oc-bar-cash">{r.isVoid ? (props.mini ? '' : 'void') : formatCost(r.cash)}</span>
            <div className="mk-oc-bar-stack" style={{ height: h + 'px' }}>
              {DEAL_SEGMENTS.map(function (s) {
                const v = r.seg[s.key];
                if (r.isVoid || !(v > 0)) return null;
                return (
                  <span
                    key={s.key}
                    className={'mk-oc-seg ' + s.cls}
                    style={{ height: Math.max(2, (v / max) * h) + 'px' }}
                  />
                );
              })}
            </div>
            <span className="mk-oc-bar-yr">{props.mini ? "'" + String(r.season).slice(2) : r.season}</span>
            {!props.mini && r.cap !== null && r.cap !== undefined && (
              <span className="mk-oc-bar-cap">{'Cap ' + formatCost(r.cap)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// The legend under a deal card: one swatch per segment the rows use.
export function DealLegend(props) {
  const rows = props.rows || [];
  const used = DEAL_SEGMENTS.filter(function (s) {
    return rows.some(function (r) { return !r.isVoid && r.seg[s.key] > 0; });
  });
  return (
    <div className="mk-oc-legend">
      <span className="mk-oc-legend-note">{props.note || 'Cash above each bar, cap charge below.'}</span>
      {used.map(function (s) {
        return (
          <span className="mk-oc-legend-item" key={s.key}>
            <span className={'mk-oc-swatch ' + s.cls} />
            {s.label}
          </span>
        );
      })}
    </div>
  );
}
