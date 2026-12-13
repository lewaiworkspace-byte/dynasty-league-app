'use client';

import { useState } from 'react';
import { submitFeedback } from '../app/settings/actions';

/**
 * APP FEEDBACK -- /settings/help, UI test batch 74 (December 13, 2026). It was a
 * "Coming soon" tile on League Office. submit_app_feedback() stores it; the
 * officers read it on the same page (officer_app_feedback()).
 */
export default function FeedbackForm() {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(true);

  async function send(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const res = await submitFeedback(body).catch(function () {
      return { ok: false, message: 'Your feedback could not be sent. Check your connection and try again.' };
    });
    setBusy(false);
    if (res && res.ok) {
      setOk(true);
      setMsg('Sent. Thank you.');
      setBody('');
    } else {
      setOk(false);
      setMsg((res && res.message) || 'Your feedback could not be sent.');
    }
  }

  return (
    <form className="set-feedback" onSubmit={send}>
      <label className="ntf-field-label" htmlFor="set-feedback-body">
        What should we fix or add?
      </label>
      <textarea
        id="set-feedback-body"
        className="ntf-input set-textarea"
        rows={4}
        maxLength={4000}
        value={body}
        onChange={function (e) {
          setBody(e.target.value);
        }}
      />
      <div className="ntf-actions">
        <button type="submit" className="btn" disabled={busy || !body.trim()}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        {msg ? (
          <span className={ok ? 'ntf-msg ntf-msg-ok' : 'ntf-msg ntf-msg-bad'} role="status">
            {msg}
          </span>
        ) : null}
      </div>
    </form>
  );
}
