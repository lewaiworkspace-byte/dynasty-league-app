'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { setTeamLogo, resetTeamLogo } from '../app/settings/actions';

/**
 * TEAM LOGO -- /settings/logo, UI test batch 74 (December 13, 2026; Lewis: "add a
 * section to change your team logo and automatically load each owner's current
 * logo").
 *
 * The picture goes from the browser straight to the public team-logos Storage
 * bucket, under <team_id>/<time>.<ext>: the bucket's insert policy lets an
 * owner write only in his own team's folder, and it refuses anything over 1 MB
 * or not PNG, JPEG or WebP (the checks here only warn early). Then
 * set_my_team_logo(path) points teams.logo_path at it. Earlier uploads stay in
 * the bucket; nothing is deleted. "Use the league's logo" clears logo_path.
 *
 * Every disc reads /team-logo/<ABBREV> (TeamDisc.js), cached five minutes, so
 * the preview here adds a cache-buster and other pages catch up within that.
 */
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export default function TeamLogoForm({ teamId, abbrev, hasCustom }) {
  const router = useRouter();
  const [stamp, setStamp] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(true);

  function say(good, text) {
    setOk(good);
    setMsg(text);
  }

  async function upload(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || busy) return;
    const ext = TYPES[file.type];
    if (!ext) return say(false, 'Pick a PNG, JPEG or WebP picture.');
    if (file.size > 1024 * 1024) return say(false, 'That picture is over 1 MB. Pick a smaller one.');
    setBusy(true);
    setMsg(null);
    try {
      const path = teamId + '/' + Date.now() + '.' + ext;
      const up = await supabase.storage.from('team-logos').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) {
        setBusy(false);
        return say(false, up.error.message || 'The upload failed. Try again.');
      }
      const res = await setTeamLogo(path);
      setBusy(false);
      if (!res || !res.ok) return say(false, (res && res.message) || 'The logo could not be saved.');
      setStamp(Date.now());
      say(true, 'Saved. Your new logo shows across the app within a few minutes.');
      router.refresh();
    } catch (err) {
      setBusy(false);
      say(false, 'The upload failed. Check your connection and try again.');
    }
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const res = await resetTeamLogo().catch(function () {
      return { ok: false, message: 'The logo could not be reset. Check your connection and try again.' };
    });
    setBusy(false);
    if (!res || !res.ok) return say(false, (res && res.message) || 'The logo could not be reset.');
    setStamp(Date.now());
    say(true, "Back to the league's logo.");
    router.refresh();
  }

  return (
    <div className="set-logo">
      <span className="set-logo-big team-disc has-logo" aria-hidden="true">
        <span className="team-disc-tri">{abbrev}</span>
        <span className="team-disc-logo" style={{ backgroundImage: 'url(/team-logo/' + abbrev + '?v=' + stamp + ')' }} />
      </span>
      <div className="ntf-actions set-logo-actions">
        <label className={'btn' + (busy ? ' is-busy' : '')}>
          {busy ? 'Working…' : 'Upload a new logo'}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={busy} hidden />
        </label>
        {hasCustom ? (
          <button type="button" className="btn btn-secondary" onClick={reset} disabled={busy}>
            Use the league&apos;s logo
          </button>
        ) : null}
      </div>
      {msg ? (
        <p className={ok ? 'ntf-msg ntf-msg-ok' : 'ntf-msg ntf-msg-bad'} role="status">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
