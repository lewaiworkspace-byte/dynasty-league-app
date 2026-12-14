import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../lib/supabaseServerClient';
import { DATASETS, POSITIONS, loadContext, UNITS_NOTE } from '../../lib/dataExports';
import Breadcrumbs from '../../components/Breadcrumbs';

export const revalidate = 0;
export const metadata = { title: 'Data Center' };

/**
 * DATA CENTER -- /data. October 5, 2026.
 *
 * Two things an owner asked for in one place: download league data (CSV,
 * Excel, or Markdown written for Claude), and connect Claude to the league
 * through a personal connector link (MCP).
 *
 * THE PAGE READS NO DATASET. Each download is a plain GET form to
 * /data/export/<key>, which loads the dataset on demand -- rendering twenty
 * datasets to draw twenty buttons would be twenty full reads per visit.
 * The datasets, their filters and their wording are lib/dataExports.js's.
 *
 * Gate: the middleware, plus this page's own redirect (belt and braces).
 * Any logged-in owner. Connector keys moved to /settings/ai in UI test
 * batch 74 (December 13, 2026).
 */

function seasonOptions(ctx) {
  const out = [];
  for (let y = ctx.season + 5; y >= 2021; y--) out.push(y);
  return out;
}

function DatasetCard({ ds, ctx }) {
  const seasons = seasonOptions(ctx);
  const defSeason = ds.defaultSeason ? ds.defaultSeason(ctx) : '';
  return (
    <div className="dc-card" id={'ds-' + ds.key}>
      <div className="dc-card-title">{ds.title}</div>
      <p className="dc-card-about">{ds.about}</p>
      <form method="get" action={'/data/export/' + ds.key} className="dc-form">
        {ds.filters.length ? (
          <div className="dc-filters">
            {ds.filters.indexOf('season') !== -1 ? (
              <label className="dc-filter">
                <span>Season</span>
                <select name="season" className="ntf-input" defaultValue={String(defSeason)}>
                  {ds.requiresSeason ? null : <option value="">All seasons</option>}
                  {seasons.map(function (y) {
                    return (
                      <option key={y} value={String(y)}>
                        {y}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}
            {ds.filters.indexOf('team') !== -1 ? (
              <label className="dc-filter">
                <span>Team</span>
                <select name="team" className="ntf-input" defaultValue="">
                  <option value="">All teams</option>
                  {ctx.teams.map(function (t) {
                    return (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}
            {ds.filters.indexOf('position') !== -1 ? (
              <label className="dc-filter">
                <span>Position</span>
                <select name="position" className="ntf-input" defaultValue="">
                  <option value="">All</option>
                  {POSITIONS.map(function (p) {
                    return (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}
          </div>
        ) : null}
        <div className="dc-row">
          <button type="submit" name="format" value="csv" className="btn btn-secondary dc-small">
            CSV
          </button>
          <button type="submit" name="format" value="xlsx" className="btn btn-secondary dc-small">
            Excel
          </button>
          <button type="submit" name="format" value="md" className="btn btn-secondary dc-small">
            Claude (.md)
          </button>
        </div>
      </form>
    </div>
  );
}

export default async function DataCenterPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=' + encodeURIComponent('/data'));

  let ctx = null;
  let ctxError = null;
  try {
    ctx = await loadContext(supabase);
  } catch (e) {
    ctxError = e && e.message ? e.message : String(e);
  }


  const groups = [];
  DATASETS.forEach(function (d) {
    let g = groups.find(function (x) {
      return x.title === d.group;
    });
    if (!g) {
      g = { title: d.group, items: [] };
      groups.push(g);
    }
    g.items.push(d);
  });

  return (
    <main className="page set-page dc-page">
      <Breadcrumbs trail={[{ label: 'Settings', href: '/settings' }, { label: 'Data Center' }]} />
      <div className="eyebrow">Settings</div>
      <h1>Data Center</h1>
      <p className="subhead">
        Download league data as CSV, Excel or a Markdown file written for Claude.
      </p>

      <nav className="set-nav" aria-label="Data Center sections">
        <a href="#briefing">Briefing pack</a>
        <a href="#downloads">Downloads</a>
      </nav>

      <section id="briefing" className="set-section">
        <h2 className="section-heading">Briefing pack</h2>
        <p>
          One Markdown file with the standings, every team&apos;s cap and cash, every roster, draft
          picks, the Player Value Chart, the top free agents and recent transactions. Drop it into a
          Claude chat or project and ask questions.
        </p>
        <a className="btn" href="/data/export/briefing?format=md">
          Download briefing (.md)
        </a>
      </section>

      <section id="downloads" className="set-section">
        <h2 className="section-heading">Downloads</h2>
        <p className="ntf-fine">
          {UNITS_NOTE} Figures are to the cent, not rounded to the dollar as they are on screen. Everything here is what every owner can see in
          the app; nothing sealed is included.
        </p>
        {ctxError ? (
          <p className="ntf-error">The league could not be read, so downloads are unavailable: {ctxError}</p>
        ) : (
          groups.map(function (g) {
            return (
              <div key={g.title} className="dc-group">
                <h3 className="set-h3">{g.title}</h3>
                <div className="dc-cards">
                  {g.items.map(function (d) {
                    return <DatasetCard key={d.key} ds={d} ctx={ctx} />;
                  })}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* UI test batch 74 (December 13, 2026; Lewis: "Move it from Data Center"):
          Connect Claude is now Settings > Connect an AI, and only there. */}
      <p className="empty-note">
        To let an AI such as Claude or ChatGPT read the league, go to <a href="/settings/ai">Settings › Connect an AI</a>.
      </p>
    </main>
  );
}
