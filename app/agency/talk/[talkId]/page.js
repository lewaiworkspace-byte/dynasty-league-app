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
 * PLAYER NEGOTIATING PATIENCE (Lewis, Dec 6: "a small bar graph ... red, yellow, green and numbers", then
 * "combine all 5 attempts into a single smooth bar", the two low offers the lower 50% and the three close
 * offers the upper 50%). One bar, red to yellow to green; each slot is one offer at that level; used slots go grey
 * from the top of their half down. The last offer of each half ends talks (PAM-81). Counts and limits are
 * edfl_agency_talk().patience, the engine's own figures (each level counted separately; no level adds to the other).
 */
function Patience({ p }) {
  if (!p || !p.low || !p.close) return null;
  const lowN = Number(p.low.ends_on) || 0;
  const closeN = Number(p.close.ends_on) || 0;
  if (lowN === 0 || closeN === 0) return null;
  const lowUsed = Math.min(Number(p.low.used) || 0, lowN);
  const closeUsed = Math.min(Number(p.close.used) || 0, closeN);
  const left = (n, used) => (used >= n - 1 ? 'the next one ends talks' : (n - 1 - used) + ' before the last');
  const slots = [];
  // A half drains from its top (right) end, so what is left of the colour is the patience left.
  for (let i = 0; i < lowN; i += 1) slots.push({ k: 'l' + i, w: 50 / lowN, used: i >= lowN - lowUsed });
  for (let i = 0; i < closeN; i += 1) slots.push({ k: 'c' + i, w: 50 / closeN, used: i >= closeN - closeUsed });
  return (
    <section className="ag-pat" aria-label="Player negotiating patience">
      <div className="ag-stand-h">Player negotiating patience</div>
      <div className="ag-pat-bar" aria-hidden="true">
        {slots.map((x) => (
          <span key={x.k} className={'ag-pat-seg' + (x.used ? ' is-used' : '')} style={{ flexBasis: x.w + '%' }} />
        ))}
      </div>
      <div className="ag-pat-legend">
        <span>Low offers: {lowUsed} of {lowN} used, {left(lowN, lowUsed)}</span>
        <span>Close offers: {closeUsed} of {closeN} used, {left(closeN, closeUsed)}</span>
      </div>
      <div className="ag-pat-foot">An offensively low offer ends talks at once.</div>
    </section>
  );
}

/**
 * MOCKUP (Lewis, Dec 6, 6:16 PM ET: "mock up your recommendation of 2 + 4"): offer chips plus the agent's tone
 * line, drawn under the current bar so he can compare. Same figures (edfl_agency_talk().patience). A filled chip is
 * an offer used; the ringed chip is the one that ends talks. The tone sentence is composed here only for the
 * mockup: if Lewis picks it, the sentence moves into the database (a sentence the league reads is built in SQL).
 */
function PatienceChips({ p }) {
  if (!p || !p.low || !p.close) return null;
  const lowN = Number(p.low.ends_on) || 0;
  const closeN = Number(p.close.ends_on) || 0;
  if (lowN === 0 || closeN === 0) return null;
  const lowUsed = Math.min(Number(p.low.used) || 0, lowN);
  const closeUsed = Math.min(Number(p.close.used) || 0, closeN);
  const lowLeft = lowN - lowUsed;
  const closeLeft = closeN - closeUsed;
  let tone = "He's open to talking.";
  let mood = 'is-good';
  if (lowLeft <= 1 && closeLeft <= 1) { tone = 'One more miss and he walks.'; mood = 'is-bad'; }
  else if (lowLeft <= 1) { tone = 'One more low offer and he walks.'; mood = 'is-bad'; }
  else if (closeLeft <= 1) { tone = 'One more close offer and he walks.'; mood = 'is-bad'; }
  else if (lowUsed + closeUsed > 0) { tone = "He's losing patience."; mood = 'is-warn'; }
  const group = (label, n, used) => (
    <div className="ag-chp-g">
      <div className="ag-chp-gl">{label}</div>
      <div className="ag-chp-row">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={'ag-chp' + (i < used ? ' is-used' : '') + (i === n - 1 ? ' is-last' : '')} />
        ))}
      </div>
    </div>
  );
  const plural = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
  return (
    <section className="ag-chp-box" aria-label="Player negotiating patience (mockup)">
      <div className="ag-chp-tag">Mockup: offer chips and the agent&rsquo;s tone</div>
      <div className={'ag-chp-tone ' + mood}>{tone}</div>
      <div className="ag-chp-groups" aria-hidden="true">
        {group('Low', lowN, lowUsed)}
        {group('Close', closeN, closeUsed)}
      </div>
      <div className="ag-chp-left">
        {plural(lowLeft, 'low offer')} left · {plural(closeLeft, 'close offer')} left · the ringed one ends talks
      </div>
    </section>
  );
}

function PatienceCompare({ p }) {
  return (<><Patience p={p} /><PatienceChips p={p} /></>);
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
      {open ? <PatienceCompare p={t.patience} /> : null}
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
        standing={<Standing s={t.standing} patience={open ? <PatienceCompare p={t.patience} /> : null} />}
        startTerms={t.standing && t.standing.last_offer ? t.standing.last_offer.terms : null} />
    </main>
  );
}
