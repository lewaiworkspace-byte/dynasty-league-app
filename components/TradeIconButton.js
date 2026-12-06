'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { toggleTradeIcon } from '../app/trades/iconActions';

// THE TRADE ICON, AS A BUTTON -- Trades rework (UI test, December 2026).
//
// Lewis's four pictures (Roster canvas, UI test batch 23): 'none' (faint grey
// arrow), 'interest' (red arrow), 'block' (green arrow), 'both'. Until this
// batch the icon was display only. Lewis, December 5, 2026: tapping it toggles,
// and the same tap works everywhere it is drawn (Roster rows, the player cards,
// the Trades page and the partner screen):
//   * on your own player: on or off the trade block;
//   * on anyone else's: your interest on or off. The whole league sees that
//     there is interest; only the holder sees which teams.
// The write and the new picture are the database's (app/trades/iconActions.js).
// This file only draws the picture it is told and reports a refusal verbatim.
//
// props: state, mine, contractId, playerId, teamId (holder), name,
//        onBlock (mine only: whether he is on the block now),
//        canTap (false for an observer or a signed-out view: picture only),
//        className, size (px; default 22).

export const TRADE_ICON = {
  none: { src: '/icons/trade-block/trade-block-none.png', words: 'not on the trade block, no interest' },
  interest: { src: '/icons/trade-block/trade-block-interest.png', words: 'not on the trade block, other owners interested' },
  block: { src: '/icons/trade-block/trade-block-block.png', words: 'on the trade block, no interest yet' },
  both: { src: '/icons/trade-block/trade-block-both.png', words: 'on the trade block, other owners interested' },
};

export default function TradeIconButton(props) {
  const router = useRouter();
  const [state, setState] = useState(props.state || 'none');
  const [pending, startTransition] = useTransition();
  // A refresh after the write hands down the database's picture again.
  useEffect(function () { setState(props.state || 'none'); }, [props.state]);
  const t = TRADE_ICON[state] || TRADE_ICON.none;
  const size = props.size || 22;
  const onBlock = state === 'block' || state === 'both';
  const name = props.name || 'this player';

  const label = props.mine
    ? (onBlock ? 'Take ' + name + ' off the trade block' : 'Put ' + name + ' on the trade block')
    : 'Show or withdraw your trade interest in ' + name;

  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={'tib-img' + (state === 'none' ? ' is-none' : '')}
      src={t.src}
      width={size}
      height={size}
      alt={props.canTap === false ? 'Trade block: ' + t.words : ''}
    />
  );

  if (props.canTap === false || !props.contractId || !props.playerId || !props.teamId) {
    return <span className={'tib' + (props.className ? ' ' + props.className : '')} title={'Trade block: ' + t.words}>{img}</span>;
  }

  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;
    startTransition(async function () {
      let res;
      try {
        res = await toggleTradeIcon({
          mine: Boolean(props.mine),
          contractId: props.contractId,
          playerId: props.playerId,
          teamId: props.teamId,
          on: props.mine ? !onBlock : undefined,
        });
      } catch (err) {
        toast.error('Could not reach the server: ' + ((err && err.message) || 'unknown error'));
        return;
      }
      if (!res || res.ok !== true) {
        toast.error((res && res.message) || 'The trade block could not be changed.');
        return;
      }
      if (res.icon) setState(res.icon);
      if (props.mine) {
        toast.success(onBlock ? name + ' is off the trade block.' : name + ' is on the trade block.');
      } else {
        toast.success(res.interested
          ? 'Interest shown in ' + name + '. His owner sees it is you; the league sees a count.'
          : 'Interest in ' + name + ' withdrawn. He stays on your private watchlist.');
      }
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      className={'tib is-tap' + (pending ? ' is-busy' : '') + (props.className ? ' ' + props.className : '')}
      aria-label={label + '. Now ' + t.words + '.'}
      title={label}
      onClick={onClick}
      disabled={pending}
    >
      {img}
    </button>
  );
}
