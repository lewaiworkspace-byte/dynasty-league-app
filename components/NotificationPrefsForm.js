'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ExplainButton from './ExplainButton';
import {
  saveNotificationGrid,
  savePushSubscription,
  removePushSubscription,
  sendTestNotification,
} from '../app/notifications/actions';

/**
 * NOTIFICATION SETTINGS -- the Notifications section of /settings.
 * October 1, 2026; redesigned December 13, 2026 (UI test batch 70).
 *
 * Lewis, Dec 13: "This has too much explanation. Change this page to simplify
 * setting options. For notifications, there needs to be a list of
 * notifications available and let the owner decide which notifications are
 * provided via each notification mode", and "You can hide a lot of the
 * notifications behind the info icons".
 *
 * So the section is three short blocks and no paragraphs:
 *   Where to reach you   one line each: Email (Change), Discord (Connect),
 *                        Phone (Turn on for this device)
 *   The grid             one row per notice, one box per channel. App is
 *                        always ticked and cannot be unticked; a channel that
 *                        is not set up shows its boxes disabled and its header
 *                        links to the line above that sets it up. Tapping a
 *                        header ticks or unticks the whole column.
 *   Public callout       the #league-office switch, then Save / Send me a test
 * Every explanation is behind the app's one info icon (ExplainButton). Each
 * grid ROW is the card's host (the card opens under the row it explains, full
 * row width); the whole grid as host opened cards below the grid, off screen.
 *
 * WHAT IT DECIDES: nothing. Which notice belongs to which row, the defaults an
 * owner has before touching the grid (today's email / Discord choices; phone
 * off) and all validation are in the database (notice_channel_on,
 * save_my_notification_grid, save_my_push_subscription). The page draws
 * my_notification_prefs().grid and hands refusals back verbatim.
 *
 * PHONE PUSH is standard Web Push: this device's browser subscribes with the
 * league's public VAPID key (from my_notification_prefs) and the subscription
 * is stored per device. iPhone allows it only from the Home Screen icon (iOS
 * 16.4+); in a Safari tab the line says so and links to /install.
 *
 * Timestamps arrive already formatted in Eastern (createdLabel, sentLabel);
 * this component never formats a date.
 */

const ROWS = [
  { section: 'Fines' },
  {
    key: 'new_problem',
    label: 'Roster out of compliance',
    info: 'The moment your roster goes out of compliance, whatever caused it, and again when another player or problem is added to one already reported. Fixed within 24 hours of that notice, it draws none of the Sunday or Monday night $25 charges.',
  },
  {
    key: 'warn_24h',
    label: 'Deadline in 24 hours',
    info: '24 hours before the weekly compliance deadline (usually Thursday at 12:00 AM ET), if you are still out.',
  },
  {
    key: 'last_call',
    label: 'Deadline in 2 hours',
    info: '2 hours before the weekly compliance deadline, if you are still out.',
  },
  {
    key: 'measured',
    label: 'Missed the deadline',
    info: 'Right after the deadline if you were out. Fix everything before the week’s first game kicks off and the roster fine is the reduced one.',
  },
  {
    key: 'charge_coming',
    label: 'Last call before a charge',
    info: '2 hours before the week’s first game kicks off, your last chance at the reduced roster fine. And 2 hours before any $25 charge attaches: the first Sunday kickoff and the Monday night kickoff for anything still open, 24 hours after an IR player loses his designation, or the kickoff of a player over a roster limit, who also scores 0 for that week.',
  },
  {
    key: 'auto_move',
    label: 'App moved a player for me',
    info: 'Whenever the app moves a player for you, or could not. Automatic IR moves are switched on or off under Roster automation.',
  },
  { key: 'resolved', label: 'Back in compliance', info: 'Once more when you are back in compliance.' },
  { section: 'Poaching' },
  {
    key: 'poach_opened',
    label: 'Poach window opened',
    info: 'The moment another team opens a poach window on one of your practice squad players. Who opened it stays hidden until the window resolves.',
  },
  {
    key: 'poach_last_call',
    label: 'Poach window closing',
    info: '3 hours before the window closes, if you have not bid to keep him.',
  },
  { key: 'poach_result', label: 'Poach result', info: 'When the window is settled: kept, poached or voided.' },
];

const KEYS = ROWS.filter(function (r) {
  return r.key;
}).map(function (r) {
  return r.key;
});

const CHANNEL_LABEL = {
  email: 'Email',
  discord_dm: 'Discord DM',
  discord_public: '#league-office',
  push: 'Phone',
};

const KIND_LABEL = {
  new_problem: 'Out of compliance',
  warn_24h: 'Deadline in 24 hours',
  last_call: 'Deadline in 2 hours',
  measured: 'Missed the deadline',
  cure_last_call: 'Last call before kickoff',
  resolved: 'Back in compliance',
  test: 'Test',
  poach_opened: 'Poach window opened',
  poach_last_call: 'Poach window closing',
  poach_result: 'Poach result',
  unit_last_call: 'Last call before $25',
  auto_move: 'Automatic IR move',
};

const STATUS_LABEL = {
  pending: 'Waiting to send',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  skipped: 'Not sent',
};

function gridFrom(p) {
  const g = (p && p.grid) || {};
  const out = {};
  KEYS.forEach(function (k) {
    const row = g[k] || {};
    out[k] = { email: Boolean(row.email), discord_dm: Boolean(row.discord_dm), push: Boolean(row.push) };
  });
  return out;
}

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deviceLabel(ua) {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows computer';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/CrOS/.test(ua)) return 'Chromebook';
  return 'Browser';
}

/* What this device can do. 'unknown' until the browser has been asked. */
async function readDevice() {
  if (typeof window === 'undefined') return { state: 'unknown' };
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const standalone =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) return { state: ios && !standalone ? 'ios_tab' : 'unsupported' };
  if (Notification.permission === 'denied') return { state: 'denied' };
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && Notification.permission === 'granted') return { state: 'on', endpoint: sub.endpoint };
  } catch (e) {
    /* fall through: the device can still turn it on */
  }
  return { state: 'off' };
}

function Info({ label, title, children }) {
  return (
    <ExplainButton label={label} title={title}>
      <p>{children}</p>
    </ExplainButton>
  );
}

export default function NotificationPrefsForm({ initial, recent }) {
  const router = useRouter();
  const p = initial || {};

  const [grid, setGrid] = useState(gridFrom(p));
  const [emailOverride, setEmailOverride] = useState(p.email_override || '');
  const [editEmail, setEditEmail] = useState(false);
  const [discordUserId, setDiscordUserId] = useState(p.discord_user_id || '');
  const [editDiscord, setEditDiscord] = useState(false);
  const [publicEnabled, setPublicEnabled] = useState(Boolean(p.discord_public_enabled));
  const [devices, setDevices] = useState(Array.isArray(p.push_devices) ? p.push_devices : []);
  const [device, setDevice] = useState({ state: 'unknown' });

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [msgOk, setMsgOk] = useState(false);

  useEffect(function () {
    let live = true;
    readDevice().then(function (d) {
      if (live) setDevice(d);
    });
    return function () {
      live = false;
    };
  }, []);

  const discordLinked = Boolean((p.discord_user_id || '').trim());
  const thisDeviceListed =
    device.state === 'on' &&
    devices.some(function (d) {
      return d.endpoint === device.endpoint;
    });
  const phoneReady = devices.length > 0;
  const otherDevices = devices.length - (thisDeviceListed ? 1 : 0);

  const columns = [
    { key: 'email', label: 'Email', ready: true },
    { key: 'discord_dm', label: 'Discord', ready: Boolean((discordUserId || '').trim()), setup: '#ntf-reach-discord' },
    { key: 'push', label: 'Phone', ready: phoneReady, setup: '#ntf-reach-phone' },
  ];

  function say(ok, text) {
    setMsgOk(ok);
    setMsg(text);
  }

  function setBox(rowKey, ch, value) {
    setGrid(function (g) {
      const next = Object.assign({}, g);
      next[rowKey] = Object.assign({}, g[rowKey]);
      next[rowKey][ch] = value;
      return next;
    });
  }

  function toggleColumn(ch) {
    setGrid(function (g) {
      const allOn = KEYS.every(function (k) {
        return g[k][ch];
      });
      const next = {};
      KEYS.forEach(function (k) {
        next[k] = Object.assign({}, g[k]);
        next[k][ch] = !allOn;
      });
      return next;
    });
  }

  async function save(e) {
    if (e) e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await saveNotificationGrid({
      grid: grid,
      emailOverride: emailOverride,
      discordUserId: discordUserId,
      discordPublicEnabled: publicEnabled,
    });
    setBusy(false);
    if (!res || !res.ok) {
      say(false, (res && res.message) || 'Your preferences could not be saved.');
      return;
    }
    setEditEmail(false);
    setEditDiscord(false);
    say(true, 'Saved.');
    router.refresh();
  }

  async function turnOn() {
    setBusy(true);
    setMsg(null);
    try {
      if (!p.push_ready || !p.vapid_public_key) {
        say(false, 'Phone notifications are not switched on for the league yet.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setDevice({ state: perm === 'denied' ? 'denied' : 'off' });
        say(false, 'Notifications were not allowed on this device.');
        return;
      }
      let reg = await navigator.serviceWorker.getRegistration('/');
      if (!reg) reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToBytes(p.vapid_public_key),
        });
      }
      const ua = navigator.userAgent || '';
      const res = await savePushSubscription({
        endpoint: sub.endpoint,
        p256dh: bytesToB64(sub.getKey('p256dh')),
        auth: bytesToB64(sub.getKey('auth')),
        userAgent: ua,
        deviceLabel: deviceLabel(ua),
      });
      if (!res || !res.ok) {
        say(false, (res && res.message) || 'Phone notifications could not be turned on.');
        return;
      }
      const prefs = res.prefs || {};
      setDevices(Array.isArray(prefs.push_devices) ? prefs.push_devices : []);
      // The first device ticks Phone on every row in the database; show that without
      // losing any other unsaved ticks on the page.
      const fresh = gridFrom(prefs);
      setGrid(function (g) {
        const next = {};
        KEYS.forEach(function (k) {
          next[k] = Object.assign({}, g[k], { push: fresh[k].push });
        });
        return next;
      });
      setDevice({ state: 'on', endpoint: sub.endpoint });
      say(true, 'Phone notifications are on for this device.');
      router.refresh();
    } catch (err) {
      say(false, 'This device could not turn on notifications. ' + (err && err.message ? err.message : ''));
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpoint = (sub && sub.endpoint) || device.endpoint;
      const res = await removePushSubscription({ endpoint: endpoint });
      if (!res || !res.ok) {
        say(false, (res && res.message) || 'Phone notifications could not be turned off.');
        return;
      }
      if (sub) await sub.unsubscribe().catch(function () {});
      setDevices(
        devices.filter(function (d) {
          return d.endpoint !== endpoint;
        })
      );
      setDevice({ state: 'off' });
      say(true, 'Phone notifications are off for this device.');
      router.refresh();
    } catch (err) {
      say(false, 'Phone notifications could not be turned off.');
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setMsg(null);
    const res = await sendTestNotification();
    setBusy(false);
    if (!res || !res.ok) {
      say(false, (res && res.message) || 'The test could not be sent.');
      return;
    }
    say(
      true,
      res.queued > 0
        ? 'Test queued on ' + res.queued + (res.queued === 1 ? ' channel' : ' channels') + '. It should arrive within a minute or two.'
        : 'Nothing to send: every outside channel is off. Save a channel first.'
    );
    router.refresh();
  }

  function phoneLine() {
    if (!p.push_ready) return <span className="ntf-reach-val ntf-muted">Not switched on for the league yet</span>;
    switch (device.state) {
      case 'unknown':
        return <span className="ntf-reach-val ntf-muted">Checking this device…</span>;
      case 'ios_tab':
        return (
          <a className="ntf-reach-val" href="/install">
            Add EDFL to your Home Screen first
          </a>
        );
      case 'unsupported':
        return <span className="ntf-reach-val ntf-muted">This browser can&rsquo;t receive notifications</span>;
      case 'denied':
        return (
          <span className="ntf-reach-val ntf-muted">
            Blocked. Allow notifications for EDFL in this device&rsquo;s settings, then reload.
          </span>
        );
      case 'on':
        return (
          <>
            <span className="ntf-reach-val">On for this device</span>
            <button type="button" className="ntf-link" disabled={busy} onClick={turnOff}>
              Turn off
            </button>
          </>
        );
      default:
        return (
          <button type="button" className="btn btn-secondary ntf-reach-btn" disabled={busy} onClick={turnOn}>
            Turn on for this device
          </button>
        );
    }
  }

  const emailShown = (emailOverride || '').trim() || p.login_email;

  return (
    <>
      <form className="ntf-form" onSubmit={save}>
        <h3 className="set-h3">Where to reach you</h3>
        <div className="ntf-reach">
          <div className="ntf-reach-row" id="ntf-reach-email">
            <span className="ntf-reach-name">Email</span>
            {editEmail ? (
              <span className="ntf-reach-edit">
                <input
                  className="ntf-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={p.login_email || 'you@example.com'}
                  value={emailOverride}
                  aria-label="Email address for notifications"
                  onChange={function (e) {
                    setEmailOverride(e.target.value);
                  }}
                />
                <button
                  type="button"
                  className="ntf-link"
                  onClick={function () {
                    setEmailOverride('');
                  }}
                >
                  Use my login address
                </button>
              </span>
            ) : (
              <>
                <span className="ntf-reach-val ntf-ellipsis">{emailShown}</span>
                <button
                  type="button"
                  className="ntf-link"
                  onClick={function () {
                    setEditEmail(true);
                  }}
                >
                  Change
                </button>
              </>
            )}
          </div>

          <div className="ntf-reach-row edfl-explain-host" id="ntf-reach-discord">
            <span className="ntf-reach-name">Discord</span>
            {editDiscord ? (
              <span className="ntf-reach-edit">
                <input
                  className="ntf-input ntf-mono"
                  inputMode="numeric"
                  placeholder="Discord user ID"
                  aria-label="Your Discord user ID"
                  value={discordUserId}
                  onChange={function (e) {
                    setDiscordUserId(e.target.value);
                  }}
                />
                <Info label="How to find your Discord user ID" title="Your Discord user ID">
                  It is a long number, not your username. In Discord: Settings, then Advanced, turn on Developer
                  Mode; then right-click (or long-press) your own name and choose Copy User ID. You must be in the
                  league&rsquo;s Discord server, with direct messages from server members allowed.
                </Info>
              </span>
            ) : discordLinked ? (
              <>
                <span className="ntf-reach-val">Connected</span>
                <button
                  type="button"
                  className="ntf-link"
                  onClick={function () {
                    setEditDiscord(true);
                  }}
                >
                  Change
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-secondary ntf-reach-btn"
                onClick={function () {
                  setEditDiscord(true);
                }}
              >
                Connect
              </button>
            )}
          </div>

          <div className="ntf-reach-row" id="ntf-reach-phone">
            <span className="ntf-reach-name">Phone</span>
            {phoneLine()}
          </div>
          {otherDevices > 0 ? (
            <p className="ntf-reach-note">
              Also on for {otherDevices} other {otherDevices === 1 ? 'device' : 'devices'}.
            </p>
          ) : null}
        </div>

        <div className="ntf-grid" role="table" aria-label="Which notices go where">
          <div className="ntf-grid-row ntf-grid-head edfl-explain-host" role="row">
            <span className="ntf-grid-label" role="columnheader">
              Notice
            </span>
            <span className="ntf-grid-col" role="columnheader">
              <span className="ntf-col-name">App</span>
              <Info label="About the App column" title="App">
                The app always shows these, with what to fix, the deadline and the fine. They can&rsquo;t be turned
                off.
              </Info>
            </span>
            {columns.map(function (c) {
              return (
                <span className="ntf-grid-col" role="columnheader" key={c.key}>
                  {c.ready ? (
                    <button
                      type="button"
                      className="ntf-col-name ntf-col-btn"
                      aria-label={'Tick or untick every ' + c.label + ' box'}
                      onClick={function () {
                        toggleColumn(c.key);
                      }}
                    >
                      {c.label}
                    </button>
                  ) : (
                    <a className="ntf-col-name ntf-col-setup" href={c.setup} aria-label={'Set up ' + c.label}>
                      {c.label}
                    </a>
                  )}
                  {c.key === 'email' ? (
                    <Info label="About the Email column" title="Email">
                      Sent to the address above. Each email says what is wrong, how to fix it, the deadline and the
                      fine.
                    </Info>
                  ) : c.key === 'discord_dm' ? (
                    <Info label="About the Discord column" title="Discord">
                      A private message from the league&rsquo;s bot. Nobody else sees it.
                      {c.ready ? '' : ' Connect Discord above to use this column.'}
                    </Info>
                  ) : (
                    <Info label="About the Phone column" title="Phone">
                      A notification on each phone or computer you turned on, even when the app is closed. Tapping it
                      opens the right page. On iPhone it works only from the EDFL icon on your Home Screen (iOS 16.4
                      or later).
                      {c.ready ? '' : ' Turn it on for this device above to use this column.'}
                    </Info>
                  )}
                </span>
              );
            })}
          </div>

          {ROWS.map(function (r) {
            if (r.section) {
              return (
                <div className="ntf-grid-section" role="row" key={'s-' + r.section}>
                  <span role="cell">{r.section}</span>
                </div>
              );
            }
            return (
              <div className="ntf-grid-row edfl-explain-host" role="row" key={r.key}>
                <span className="ntf-grid-label" role="rowheader">
                  <span className="ntf-row-name">{r.label}</span>
                  <Info label={'When: ' + r.label} title={r.label}>
                    {r.info}
                  </Info>
                </span>
                <span className="ntf-grid-col" role="cell">
                  <input type="checkbox" checked readOnly disabled aria-label={r.label + ' in the app (always on)'} />
                </span>
                {columns.map(function (c) {
                  return (
                    <span className="ntf-grid-col" role="cell" key={c.key}>
                      <input
                        type="checkbox"
                        checked={c.ready ? grid[r.key][c.key] : false}
                        disabled={!c.ready}
                        aria-label={r.label + ' by ' + c.label}
                        onChange={function (e) {
                          setBox(r.key, c.key, e.target.checked);
                        }}
                      />
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="ntf-switch-row edfl-explain-host">
          <label className="ntf-switch">
            <input
              type="checkbox"
              role="switch"
              checked={publicEnabled}
              onChange={function (e) {
                setPublicEnabled(e.target.checked);
              }}
            />
            <span>Name my team in #league-office when I&rsquo;m out of compliance</span>
          </label>
          <Info label="About the #league-office callout" title="#league-office callout">
            Robo Goodell names your team in front of the league: 24 hours before the weekly check, and right after a
            failed one. No dollar figures, but everybody will know. Compliance only: Dianna announces every poach
            window in #insider-threat for the whole league anyway.
          </Info>
        </div>

        <div className="ntf-actions">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Working…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={test}>
            Send me a test
          </button>
          {msg ? (
            <span className={msgOk ? 'ntf-msg ntf-msg-ok' : 'ntf-msg ntf-msg-bad'} role="status">
              {msg}
            </span>
          ) : null}
        </div>
      </form>

      <details className="ntf-recent">
        <summary>Your recent notifications</summary>
        {!recent || recent.length === 0 ? (
          <p className="ntf-help">None yet.</p>
        ) : (
          <ul className="ntf-recent-list">
            {recent.map(function (r, n) {
              return (
                <li className="ntf-recent-item" key={n}>
                  <span className="ntf-recent-when">{r.createdLabel}</span>
                  <span className="ntf-recent-what">
                    {KIND_LABEL[r.kind] || r.kind} · {CHANNEL_LABEL[r.channel] || r.channel}
                  </span>
                  <span className={'ntf-recent-status ntf-st-' + r.status}>
                    {STATUS_LABEL[r.status] || r.status}
                    {r.status !== 'sent' && r.last_error ? ' -- ' + r.last_error : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </details>
    </>
  );
}
