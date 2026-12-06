import PlayerLink from '../PlayerLink';
import { formatShortDateTime } from '../../lib/formatDate';

// THE CONVERSATION, as bubbles (UI test batch 46, December 5, 2026; contract actions canvas,
// Option C's Talk tab). The owner's lines sit right in teal, the player's and his agent's left,
// notes centred as chips. Every line is written in the database (agency.conversation) and is
// rendered VERBATIM; this file adds no words of its own to a line.
//
// The agent's comparable line names a player; that name links to his card (Lewis, Dec 5,
// agency_11). The name comes from the database beside the line, never parsed out of the text
// beyond finding where it sits; if it is not found in the line, the card link follows the line.
//
// No hooks, no reads: it renders in a server page.

export function LineText({ line }) {
  const name = line.comparable_player_name;
  const id = line.comparable_player_id;
  if (!id || !name) return line.line;
  const at = line.line.indexOf(name);
  if (at < 0) {
    return (
      <>
        {line.line} <PlayerLink playerId={id}>{name}</PlayerLink>
      </>
    );
  }
  return (
    <>
      {line.line.slice(0, at)}
      <PlayerLink playerId={id}>{name}</PlayerLink>
      {line.line.slice(at + name.length)}
    </>
  );
}

export default function AgencyChat({ lines, empty }) {
  if (!lines || lines.length === 0) {
    return <p className="ag-empty">{empty || 'Nothing said yet.'}</p>;
  }
  return (
    <ol className="ag-chat">
      {lines.map((l, i) => {
        if (l.speaker === 'note') {
          return (
            <li key={i} className="ag-note">
              <span>{l.line}</span>
            </li>
          );
        }
        const mine = l.speaker === 'owner';
        return (
          <li key={i} className={mine ? 'ag-say ag-say-me' : 'ag-say ag-say-them'}>
            <div className={'ag-bubble' + (l.reaction ? ' ag-r-' + l.reaction : '')}>
              <LineText line={l} />
            </div>
            <div className="ag-when">{formatShortDateTime(l.at)}</div>
          </li>
        );
      })}
    </ol>
  );
}
