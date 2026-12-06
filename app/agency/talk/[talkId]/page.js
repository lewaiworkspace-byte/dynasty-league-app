import { redirect } from 'next/navigation';
import { getCurrentViewer } from '../../../../lib/getCurrentTeamOwner';
import { agencyRead } from '../../../../lib/agencyRead';
import { formatShortDateTime } from '../../../../lib/formatDate';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import PlayerLink from '../../../../components/PlayerLink';
import Notice from '../../../../components/ui/Notice';
import { formatMoney } from '../../../../lib/formatMoney';
import AgencyChat, { LineText } from '../../../../components/agency/AgencyChat';
import OfferBuilder from '../../../../components/agency/OfferBuilder';
import { TalkMoves, RevisitAnswer } from '../../../../components/agency/AgencyMoves';

export const revalidate = 0;
export const metadata = { title: 'Negotiation' };

/**
 * ONE TALK -- the contract sheet for an extension or raise talk (UI test batches 46 and 47, Dec 5, 2026).
 * Option C of the contract actions canvas, with Lewis's Dec 5 ruling: Negotiation is the first tab.
 * edfl_agency_talk() returns the talk only to the team it belongs to (another team gets null,
 * shown here as not found, worded so it does not say whether the talk exists). The agent's lines
 * are the database's words; no sealed figure reaches the page.
 */

const KIND = { extension: 'Extension', raise: 'Raise' };
const ENDING = {
  deal: 'He signed.', offer_limit: 'Talks ended: offer limit reached.', offensively_low: 'Talks ended: offensively low offer.',
  owner_ended: 'You walked away.', agreed_to_revisit: 'You agreed to revisit later.', lapsed: 'Talks lapsed.',
  owner_withdrew: 'You withdrew your offer.',
};

/**
 * The contract the deal wrote (agency_24, Lewis's Dec 5 ruling: written automatically through the
 * league's normal checks). Every figure is the database's own: contract_year_computed's cap and PPV.
 * Money as ledger facts (formatMoney); PPV a bare number.
 */
function SignedContract({ c }) {
  const years = c.years || [];
  return (
    <section className="ag-deal ag-signed" aria-label="His new contract">
      <div className="ag-signed-h">His new contract</div>
      <div className="ag-deal-sub">
        {c.total_years} {c.total_years === 1 ? 'year' : 'years'} from {c.start_year}
        {Number(c.signing_bonus) > 0 ? ' · signing bonus ' + formatMoney(c.signing_bonus) : ''}
      </div>
      <div className="ag-signed-scroll">
        <table className="ledger ag-signed-t">
          <thead>
            <tr><th scope="col">Season</th><th scope="col">Guaranteed</th><th scope="col">Not guaranteed</th><th scope="col">Bonus</th><th scope="col">Cap</th><th scope="col">PPV</th></tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.season}>
                <th scope="row">{y.season}</th>
                <td>{formatMoney(y.guaranteed)}</td>
                <td>{formatMoney(y.non_guaranteed)}</td>
                <td>{formatMoney(y.bonus)}</td>
                <td>{formatMoney(y.cap)}</td>
                <td>{Math.round(Number(y.ppv))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PlayerLink playerId={c.player_id} className="ag-signed-link">Open his player card</PlayerLink>
    </section>
  );
}

/**
 * WHERE IT STANDS (Lewis, Dec 5 11:50 PM ET: "the player's current ask or the owner's last offer
 * needs to be on the page"). Drawn on the Length and Money tabs. His ask is the agent's latest stated
 * position, verbatim (edfl_agency_talk 'standing.ask', a demand or a comparable line); the last offer
 * is the owner's own terms with the database's total, PPV and share. No sealed figure.
 */
/**
 * PLAYER NEGOTIATING PATIENCE (Lewis, Dec 6 9:30 AM ET: "a small bar graph ... with red, yellow, green and
 * numbers"). One row per level the engine counts (PAM-81): each segment is one offer at that level, the last
 * segment is the offer that ends talks. Counts and limits are edfl_agency_talk().patience, the engine's own
 * figures; the colour only says how many offers at that level are left before the one that ends talks
 * (two or more green, one yellow, none red).
 */
const LEVEL = { low: 'Low offers', close: 'Close offers' };
function Patience({ p }) {
  if (!p) return null;
  const rows = ['low', 'close'].filter((k) => p[k] && Number(p[k].ends_on) > 0);
  if (rows.length === 0) return null;
  return (
    <section className="ag-pat" aria-label="Player negotiating patience">
      <div className="ag-stand-h">Player negotiating patience</div>
      {rows.map((k) => {
        const ends = Number(p[k].ends_on);
        const used = Math.min(Number(p[k].used) || 0, ends);
        const safe = Math.max(ends - 1 - used, 0);
        const tone = safe >= 2 ? 'good' : safe === 1 ? 'warn' : 'bad';
        const note = safe === 0
          ? 'the next one ends talks'
          : safe + ' more before the one that ends talks';
        return (
          <div key={k} className="ag-pat-r">
            <span className="ag-pat-l">{LEVEL[k]}</span>
            <span className={'ag-pat-bar is-' + tone} aria-hidden="true">
              {Array.from({ length: ends }, (_, i) => (
                <span key={i} className={'ag-pat-seg' + (i < used ? ' is-used' : '') + (i === ends - 1 ? ' is-last' : '')} />
              ))}
            </span>
            <span className="ag-pat-n">{used} of {ends} used · {note}</span>
          </div>
        );
      })}
      <div className="ag-pat-foot">An offensively low offer ends talks at once.</div>
    </section>
  );
}

function Standing({ s, patience }) {
  const ask = s && s.ask;
  const last = s && s.last_offer;
  if (!ask && !last && !patience) return null;
  return (
    <section className="ag-stand" aria-label="Where it stands">
      {patience}
      {ask ? (
        <div className="ag-stand-r">
          <div className="ag-stand-h">His ask</div>
          <div className="ag-stand-t"><LineText line={ask} /></div>
        </div>
      ) : null}
      {last ? (
        <div className="ag-stand-r">
          <div className="ag-stand-h">Your last offer{last.reaction ? ' · ' + last.reaction : ''}{last.withdrawn ? ' · withdrawn' : ''}</div>
          <div className="ag-stand-t">
            {last.years} {last.years === 1 ? 'year' : 'years'} · {formatMoney(last.total)} · {last.ppv} PPV · {last.guaranteed_share}% guaranteed
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default async function TalkPage({ params }) {
  const viewer = await getCurrentViewer();
  if (!viewer.owner && !viewer.observer) redirect('/login?next=/agency/talk/' + params.talkId);

  const r = await agencyRead('edfl_agency_talk', { p_talk: params.talkId });
  const crumbs = (label) => <Breadcrumbs trail={[{ label: 'Team', href: '/owner' }, { label: 'Contract Negotiations', href: '/agency' }, { label }]} />;
  if (!r.ok) {
    return (<main className="page">{crumbs('Negotiation')}<Notice tone="bad">This talk could not be loaded. {r.message || ''}</Notice></main>);
  }
  const t = r.data;
  if (!t) {
    return (<main className="page">{crumbs('Negotiation')}<p className="empty-note">No talk of yours here.</p></main>);
  }

  const open = !t.closed_at;
  const chat = (
    <>
      <AgencyChat lines={t.lines} />
      {open ? <Patience p={t.patience} /> : null}
      {open ? <TalkMoves talkId={t.id} /> : null}
      {!open && t.can_answer_revisit ? <RevisitAnswer talkId={t.id} /> : null}
    </>
  );
  const blocked = !open
    ? ENDING[t.ending] || 'Talks ended.'
    : t.next_offer_not_before
      ? 'Next offer no sooner than ' + formatShortDateTime(t.next_offer_not_before) + '.'
      : 'Offers are not open.';

  return (
    <main className="page ag-page">
      {crumbs(t.player_name)}
      <div className="ag-who">
        <div className="ag-who-main">
          <PlayerLink playerId={t.player_id} className="ag-who-name">{t.player_name}</PlayerLink>
          <span className="kit-chip ag-chip">{KIND[t.kind] || t.kind}</span>
        </div>
        <div className="ag-who-sub">{t.pos} · {t.stance} · opened {formatShortDateTime(t.opened_at)}</div>
      </div>
      {t.contract ? <SignedContract c={{ ...t.contract, player_id: t.player_id }} /> : null}
      <OfferBuilder mode="talk" targetId={t.id} canSend={Boolean(t.can_offer)} blockedNote={blocked} negotiation={chat}
        standing={<Standing s={t.standing} patience={open ? <Patience p={t.patience} /> : null} />}
        startTerms={t.standing && t.standing.last_offer ? t.standing.last_offer.terms : null} />
    </main>
  );
}
