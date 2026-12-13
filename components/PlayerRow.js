import { RosterFace } from '../app/team/[teamId]/RosterList';

// THE PLAYER ROW -- December 5, 2026.
//
// Lewis (screenshot of the Team page's "On waivers" card under the roster):
// "Go through the app and update everywhere that has this old version of
// displaying players to the updated version." The old version is a .ledger
// table, which below 640px stacks every player into a card of UPPERCASE
// label / value lines (PLAYER, POS, TYPE, CONTRACT ...). The updated version is
// the Roster tab's row (RosterList.js, Option C): position badge, face disc,
// bold name, a dim "POS • TEAM" line, more dim lines, figures right-aligned.
//
// This component draws that row for every other list of players, with the
// Roster tab's own classes (rc-*), so the two cannot drift apart. Wrap rows in
// <ul className="rc-list">. It decides and computes nothing: every word and
// figure on it is passed in by the page, exactly as the table cell drew it.
//
//   playerId   the row links to /player/<id> (the pop-up sheet opens the Mini
//              Player Card). No id, no link.
//   name, position, sleeperId (the face; initials when null), nflTeam
//   line       replaces the "POS • TEAM" line when given
//   tags       small status words, drawn on their own line under the name
//   lines      further dim lines (an array; null entries are skipped). Each is
//              one line, cut with an ellipsis like the Roster tab's.
//   notes      lines that must be read whole (a refusal, a claim): they wrap
//   right      { top, bottom, topClass, bottomClass }: the figures on the right
//   action     buttons or a form for the row. Drawn UNDER the link, never in
//              it: a button inside a link swallows its own click.
//   rowClass   extra classes on the <li> (rc-ct-rookie, rc-ct-practice ...)
//   onPress    (December 13, 2026, /stats) the row is a <button> that calls
//              this instead of a link; `expanded` sets its aria-expanded. The
//              page draws what opens in `action`. Wins over playerId.

const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'];
const CT = { 'ct-rookie': 'rc-ct-rookie', 'ct-practice': 'rc-ct-practice' };

export default function PlayerRow(props) {
  const pos = props.position || '';
  const posKey = POSITIONS.indexOf(pos) >= 0 ? pos : '';
  const team = props.nflTeam || 'FA';
  const firstLine =
    props.line !== undefined ? props.line : pos ? pos + ' • ' + team : team;
  const lines = (props.lines || []).filter(function (l) {
    return l !== null && l !== undefined && l !== false && l !== '';
  });
  const notes = (props.notes || []).filter(function (l) {
    return l !== null && l !== undefined && l !== false && l !== '';
  });
  const right = props.right || null;
  const cls =
    'rc-row edfl-pr' +
    (props.markerClass && CT[props.markerClass] ? ' ' + CT[props.markerClass] : '') +
    (props.rowClass ? ' ' + props.rowClass : '') +
    (props.action ? ' has-act' : '');

  const inner = (
    <>
      <span className={'rc-pos' + (posKey ? ' is-' + posKey : '')} aria-hidden="true">
        {pos || '–'}
      </span>
      <RosterFace sleeperId={props.sleeperId || null} name={props.name || ''} />
      <span className="rc-id">
        <span className="rc-name" style={{ display: 'block' }}>
          {props.name}
        </span>
        {firstLine ? (
          <span className="rc-line" style={{ display: 'block' }}>
            {firstLine}
          </span>
        ) : null}
        {props.tags ? (
          <span className="rc-line edfl-pr-tags" style={{ display: 'block' }}>
            {props.tags}
          </span>
        ) : null}
        {lines.map(function (l, i) {
          return (
            <span key={i} className="rc-line" style={{ display: 'block' }}>
              {l}
            </span>
          );
        })}
        {notes.map(function (l, i) {
          return (
            <span key={'n' + i} className="rc-line edfl-pr-wrap" style={{ display: 'block' }}>
              {l}
            </span>
          );
        })}
      </span>
      {right && (right.top !== undefined || right.bottom !== undefined) ? (
        <span className="rc-pts edfl-pr-right">
          {right.top !== undefined && right.top !== null ? (
            <b className={right.topClass || undefined}>{right.top}</b>
          ) : null}
          {right.bottom !== undefined && right.bottom !== null ? (
            <span className={right.bottomClass || undefined}>{right.bottom}</span>
          ) : null}
        </span>
      ) : null}
    </>
  );

  return (
    <li className={cls}>
      {props.onPress ? (
        <button
          type="button"
          className="rc-rowlink edfl-pr-press"
          aria-expanded={props.expanded ? true : false}
          onClick={props.onPress}
        >
          {inner}
        </button>
      ) : props.playerId ? (
        <a className="rc-rowlink" href={'/player/' + props.playerId} aria-label={props.name}>
          {inner}
        </a>
      ) : (
        <div className="rc-rowlink">{inner}</div>
      )}
      {props.action ? <div className="edfl-pr-act">{props.action}</div> : null}
    </li>
  );
}
