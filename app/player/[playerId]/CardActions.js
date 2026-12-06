'use client';

import { useState, useTransition } from 'react';
import ExplainButton from '../../../components/ExplainButton';
import TradeIconButton from '../../../components/TradeIconButton';
import { toggleWatchlist } from '../../players/actions';

// THE CARDS' ACTION BOXES -- UI test batch 32, November 21, 2026.
//
// Lewis's canvas "EDFL Player Cards (test site): Mini and Full" and his notes
// on it: "This is the actions box if the player belongs to the owner. If the
// player belongs to another owner, change this to 4 options Watch List, Trade,
// Poach, and Claim (grey out if those options are not available to the
// owner)", "Change Watch List and Trade to the icons we used on roster with
// the same color schemes pending the status and preferences of the owners",
// "Use the Trade Icon here too", "add info icons", and (Nov 21) "Just grey out
// things that aren't a capability yet".
//
// THESE BUTTONS DECIDE NOTHING. Every state arrives as a prop from the
// database's own columns (loadActions.js); a button the app cannot do yet, or
// that the viewer cannot use right now, is drawn GREYED (dashed border, grey
// ink, disabled), never hidden and never a link that opens on nothing.
//
//   OwnActions    the owner's own player: Restructure, Extend, Pay cut, Trade
//                 block, Trade, Cut/Waive. Extend and Pay cut are not built
//                 (greyed). Trade block is his trade-block icon, and a tap puts
//                 him on or off the block (Trades rework, December 2026). Trade
//                 opens the Trade desk.
//   OtherActions  another owner's player: Watch (the Roster/Players
//                 clipboard), Trade (his trade-block icon; a tap shows or
//                 withdraws your interest, Lewis, December 5, 2026; "Propose a
//                 trade" under the grid opens the desk with him added), Poach
//                 (opens the bid form at his floor), Claim (opens the waiver
//                 claim). Poach and Claim are open only when the Players screen
//                 would offer them.
//   The icon's tap is components/TradeIconButton.js, the same everywhere.

const TRADE_ICON = {
  none: { src: '/icons/trade-block/trade-block-none.png', words: 'not on the trade block, no interest' },
  interest: { src: '/icons/trade-block/trade-block-interest.png', words: 'not on the trade block, other owners interested' },
  block: { src: '/icons/trade-block/trade-block-block.png', words: 'on the trade block, no interest yet' },
  both: { src: '/icons/trade-block/trade-block-both.png', words: 'on the trade block, other owners interested' },
};

function TradeImg({ state }) {
  const t = TRADE_ICON[state] || TRADE_ICON.none;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={'ca-ico' + (state === 'none' || !TRADE_ICON[state] ? ' is-faint' : '')} src={t.src} width="30" height="30" alt="" />
  );
}

export function OwnActions({ variant, teamId, contractId, playerId, name, tradeIcon }) {
  const mini = variant === 'mini';
  return (
    <div className={'ca-grid is-three' + (mini ? ' is-mini' : '')}>
      <a className="ca-btn is-primary" href="/restructure" title="Turn salary into a signing bonus to free cap room.">
        Restructure
      </a>
      <button type="button" className="ca-btn is-off" disabled title="Add years to his contract. Not built yet.">
        Extend
      </button>
      <button type="button" className="ca-btn is-off" disabled title="Take less money for the rest of his contract. Not built yet.">
        Pay cut
      </button>
      <TradeIconButton
        className="ca-btn is-icon ca-tib"
        size={30}
        state={tradeIcon || 'none'}
        mine
        contractId={contractId}
        playerId={playerId}
        teamId={teamId}
        name={name}
      />
      <a className="ca-btn" href="/trades/new" title="Opens the Trade desk.">
        Trade
      </a>
      {teamId ? (
        <a
          className="ca-btn"
          href={'/team/' + teamId + '?tab=roster' + (contractId ? '&cut=' + contractId : '')}
          title="On your Roster tab: the Cut dialog shows dead money and savings before you confirm."
        >
          Cut/Waive
        </a>
      ) : (
        <button type="button" className="ca-btn is-off" disabled>
          Cut/Waive
        </button>
      )}
    </div>
  );
}

function WatchToggle({ playerId, name, initial }) {
  const [on, setOn] = useState(Boolean(initial));
  const [msg, setMsg] = useState('');
  const [pending, startTransition] = useTransition();

  function onClick() {
    if (pending) return;
    const was = on;
    setOn(!was);
    setMsg('');
    startTransition(async function () {
      const res = await toggleWatchlist(playerId);
      if (!res || res.ok !== true) {
        setOn(was);
        setMsg((res && res.message) || 'The watchlist could not be changed.');
        return;
      }
      setOn(res.watching);
    });
  }

  return (
    <>
      <button
        type="button"
        className="ca-btn is-icon"
        aria-pressed={on ? 'true' : 'false'}
        aria-label={on ? 'On your watchlist: ' + name + '. Tap to take him off' : 'Add ' + name + ' to your watchlist'}
        title={on ? 'On your watchlist' : 'Add to your watchlist'}
        onClick={onClick}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="ca-ico" src={on ? '/brand/watchlist-on.webp' : '/brand/watchlist-off.webp'} width="30" height="30" alt="" />
      </button>
      {msg ? (
        <span className="ca-msg" role="status">
          {msg}
        </span>
      ) : null}
    </>
  );
}

function Cell({ label, about, children }) {
  return (
    <div className="ca-cell">
      {children}
      <div className="ca-cap">
        {label}
        <ExplainButton label={'About ' + label} title={label}>
          {about}
        </ExplainButton>
      </div>
    </div>
  );
}

export function OtherActions({ playerId, name, canWatch, watching, tradeHref, tradeIcon, contractId, holderTeamId, poachHref, claimHref, error }) {
  return (
    <>
      <div className="ca-grid is-four edfl-explain-host">
        <Cell
          label="Watch"
          about={
            <p>
              Adds him to your watch list so you can follow him. You choose who sees your mark: only you, the
              player&rsquo;s owner, or the whole league (on the Watchlist tab).
            </p>
          }
        >
          {canWatch ? (
            <WatchToggle playerId={playerId} name={name} initial={watching} />
          ) : (
            <button type="button" className="ca-btn is-icon is-off" disabled title="Only a team owner keeps a watchlist.">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="ca-ico is-faint" src="/brand/watchlist-off.webp" width="30" height="30" alt="" />
            </button>
          )}
        </Cell>
        <Cell
          label="Trade"
          about={
            <p>
              His trade block status: faint, not on the block; red arrow, other owners are interested; green arrow,
              on the block; both arrows, on the block with interest. Tap it to show or withdraw your interest: the
              whole league sees that there is interest, and only his owner sees that it is you. Withdrawing leaves
              him on your private watchlist.
            </p>
          }
        >
          {tradeHref ? (
            <TradeIconButton
              className="ca-btn is-icon ca-tib"
              size={30}
              state={tradeIcon || 'none'}
              contractId={contractId}
              playerId={playerId}
              teamId={holderTeamId}
              name={name}
              canTap={Boolean(canWatch)}
            />
          ) : (
            <button type="button" className="ca-btn is-icon is-off" disabled title="He is not on a roster, so there is no one to trade with.">
              <TradeImg state="none" />
            </button>
          )}
        </Cell>
        <Cell
          label="Poach"
          about={
            <p>
              Opens a bid on him at his poach floor. It is available only when you can bid on him right now.
              Otherwise it is greyed.
            </p>
          }
        >
          {poachHref ? (
            <a className="ca-btn" href={poachHref}>
              Poach
            </a>
          ) : (
            <button type="button" className="ca-btn is-off" disabled>
              Poach
            </button>
          )}
        </Cell>
        <Cell
          label="Claim"
          about={
            <p>
              Opens a waiver claim on him. It is available only while he is on waivers. If you win, you take on his
              salary from the waive onward, and his signing bonus stays with the team that waived him.
            </p>
          }
        >
          {claimHref ? (
            <a className="ca-btn" href={claimHref}>
              Claim
            </a>
          ) : (
            <button type="button" className="ca-btn is-off" disabled>
              Claim
            </button>
          )}
        </Cell>
      </div>
      {tradeHref ? (
        <a className="ca-tradelink" href={tradeHref}>
          Propose a trade for him
        </a>
      ) : null}
      {error ? <p className="form-error">The buttons&rsquo; states could not be read: {error}. They are greyed until they can.</p> : null}
    </>
  );
}
