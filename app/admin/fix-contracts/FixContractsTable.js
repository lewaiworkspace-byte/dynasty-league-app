'use client';

import { useState, useMemo } from 'react';
import { deleteContract } from './actions';
import { formatMoney } from '../../../lib/formatMoney';
import PlayerRow from '../../../components/PlayerRow';

export default function FixContractsTable({ rows, teams }) {
  const [teamFilter, setTeamFilter] = useState('');
  const [search, setSearch] = useState('');
  const [pendingId, setPendingId] = useState(null); // contract awaiting a reason
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!teamFilter || r.teamName === teamFilter) &&
        (!q || r.playerName.toLowerCase().includes(q))
    );
  }, [rows, teamFilter, search]);

  async function confirmDelete(row) {
    setError(null);
    setBusy(true);
    // deleteContract RETURNS its refusals (a thrown message is masked in
    // production); the catch is for transport failures only.
    try {
      const result = await deleteContract(row.id, reason);
      if (result && result.ok) {
        setDone('Deleted ' + row.playerName + "'s contract with " + row.teamName + '.');
        setPendingId(null);
        setReason('');
      } else {
        setError((result && result.message) || 'The deletion was refused and nothing was changed.');
      }
    } catch (err) {
      setError(
        'Could not reach the server. Reload the page and check the action log before trying again. (' +
          (err && err.message ? err.message : String(err)) +
          ')'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <p className="page-actions">
        <a href="/">← Home</a> · <a href="/actions">Action Log</a>
      </p>
      <p className="eyebrow">Commissioner</p>
      <h1 className="team-name">Fix Contracts</h1>

      <div className="assistant-box" style={{ borderColor: 'var(--accent-rust)' }}>
        <p style={{ marginTop: 0 }}>
          <strong>This permanently deletes a contract and all of its years.</strong> It&apos;s for
          correcting mistakes — a contract entered wrong, or leftover test data. It is{' '}
          <em>not</em> how you cut a player: a real cut produces dead cap and keeps the contract on
          record. Cut a player from that team&apos;s page instead.
        </p>
        <p className="empty-note" style={{ marginBottom: 0 }}>
          Every deletion is recorded in the{' '}
          <a href="/actions">public action log</a> along with your reason and a full snapshot of
          what was removed. Owners can read it.
        </p>
      </div>

      {error && <div className="form-error">{error}</div>}
      {done && (
        <p className="empty-note" style={{ color: 'var(--accent-gold)' }}>
          ✓ {done} <a href="/actions">View in the log →</a>
        </p>
      )}

      <div className="form-row">
        <label>
          Team
          <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
            <option value="">All teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.name}>{t.name}</option>
            ))}
          </select>
        </label>
        <label>
          Player
          <input
            type="text"
            placeholder="Search by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      <p className="empty-note">
        {filtered.length} of {rows.length} contract{rows.length === 1 ? '' : 's'}
      </p>

      {filtered.length === 0 ? (
        <p className="empty-note">No contracts match.</p>
      ) : (
        // THE PLAYER ROW (December 5, 2026): the Roster tab's row in place of
        // the stacked label/value table. Not a link (the table had none);
        // Delete sits under the row.
        <ul className="rc-list" aria-label="Contracts">
          {filtered.map((r) => (
            <PlayerRow
              key={r.id}
              name={r.playerName}
              position={r.position}
              line={(r.position ? r.position + ' \u2022 ' : '') + (r.teamName || '')}
              lines={[
                (r.contractType ? r.contractType.replace(/_/g, ' ') : '') +
                  ' · ' +
                  r.status +
                  ' · ' +
                  r.startYear +
                  '–' +
                  (r.startYear + r.totalYears - 1) +
                  (r.voidYears > 0 ? ' +' + r.voidYears + 'v' : ''),
              ]}
              right={{ top: formatMoney(r.signingBonusTotal), bottom: 'bonus' }}
              action={<>
                  {pendingId === r.id ? (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        autoFocus
                        placeholder="Reason (required, public)"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        style={{ minWidth: 220 }}
                      />
                      <button
                        className="btn"
                        disabled={busy || !reason.trim()}
                        onClick={() => confirmDelete(r)}
                      >
                        {busy ? 'Deleting…' : 'Confirm Delete'}
                      </button>
                      <button
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          setPendingId(null);
                          setReason('');
                          setError(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      className="btn"
                      onClick={() => {
                        setPendingId(r.id);
                        setReason('');
                        setError(null);
                        setDone(null);
                      }}
                    >
                      Delete
                    </button>
                  )}
              </>}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
