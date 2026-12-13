// Every timestamp this app displays is formatted in Eastern, explicitly,
// in both server and client contexts.
//
// The bug this exists to prevent: Date.prototype.toLocaleString() with no
// timeZone option formats in whatever zone the code happens to be running
// in. Server Components run on Vercel (UTC) and printed 2:58 AM Aug 5;
// client components run in the owner's browser and printed 10:58 PM Aug 4
// for an Eastern owner. The same instant rendered four hours apart
// depending on which page showed it, and an owner reading a server-rendered
// close time believed they had four more hours than they did. Owners are
// also spread across zones, so browser-local rendering meant two owners
// saw different close times for the same tier.
//
// The IANA zone name is used deliberately, NOT a fixed offset. It handles
// the EDT/EST transition on its own; a hardcoded -4 or -5 would be right
// today and silently wrong from the first Sunday in November, mid-season.
export const EASTERN_TIME_ZONE = 'America/New_York';

const EM_DASH = '—';

// A DATE column ('2026-08-03') carries no time and no zone. new Date()
// parses it as UTC midnight, so formatting it in Eastern would render the
// PREVIOUS day (UTC midnight is 8 PM the day before in New York). Those
// values are calendar dates, not instants, so they're formatted in UTC --
// which is where Date put them -- and come out exactly as stored.
//
// Anything with a time component is a real instant and does get converted
// to Eastern.
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toDate(ts) {
  const d = ts instanceof Date ? ts : new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isMissing(ts) {
  return ts === null || ts === undefined || ts === '';
}

function isBareDate(ts) {
  return typeof ts === 'string' && BARE_DATE.test(ts.trim());
}

/**
 * Full date and time in Eastern, e.g. "Aug 4, 2026, 10:58 PM ET".
 * Use for anything showing a time: tier open/close windows, armed_at,
 * resolved_at, verified_at, submitted_at, action log entries.
 */
export function formatDateTime(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return (
    d.toLocaleString('en-US', {
      timeZone: EASTERN_TIME_ZONE,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' ET'
  );
}

/**
 * Compact date and time in Eastern, e.g. "Aug 4, 10:58 PM ET" -- no year.
 * Matches what app/bids/page.js's old formatWindow() produced, plus the
 * zone suffix it was missing.
 */
export function formatShortDateTime(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return (
    d.toLocaleString('en-US', {
      timeZone: EASTERN_TIME_ZONE,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' ET'
  );
}

/**
 * Date only, e.g. "Aug 4, 2026". No time, and deliberately no ET suffix --
 * a bare calendar date isn't a clock reading and labelling it with a zone
 * would imply a precision it doesn't have.
 *
 * Handles both shapes correctly: a DATE column renders the stored calendar
 * date unshifted, while a timestamptz renders the date it fell on in
 * Eastern.
 */
export function formatDate(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return d.toLocaleDateString('en-US', {
    timeZone: isBareDate(ts) ? 'UTC' : EASTERN_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * The calendar date an instant falls on in Eastern, as 'YYYY-MM-DD' -- the
 * same shape as a view's local_date column, so the two compare as strings.
 * Returns null for a missing or unparseable instant. November 11, 2026 (UI
 * test batch 9): the League Calendar's server component uses it for "today",
 * then hands the string to its client components so nothing re-reads the
 * clock in the browser (a hydration bug, money-and-dates.md).
 */
export function easternDateKey(ts) {
  if (isMissing(ts)) return null;
  const d = toDate(ts);
  if (!d) return null;
  return d.toLocaleDateString('en-CA', {
    timeZone: EASTERN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/**
 * Weekday and date in Eastern, e.g. "Wed, Nov 11" -- the shape of the
 * league_calendar view's day_label, for an instant the view did not render
 * (the League Calendar's "today").
 */
export function formatWeekdayDate(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return d.toLocaleDateString('en-US', {
    timeZone: isBareDate(ts) ? 'UTC' : EASTERN_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Month and day in Eastern, e.g. "Nov 13" -- no year and no zone, for a short
 * list of recent things where the year is never in doubt (the League page's
 * Recent Transactions, UI test batch 15, November 14, 2026).
 */
export function formatMonthDay(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return d.toLocaleDateString('en-US', {
    timeZone: isBareDate(ts) ? 'UTC' : EASTERN_TIME_ZONE,
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Clock time only in Eastern, e.g. "5:16 PM" -- for a row under a day header
 * that already names the date (the league transaction log, December 13, 2026).
 * No zone suffix: the whole app is in Eastern and the header carries the day.
 */
export function formatClockTime(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return d.toLocaleTimeString('en-US', {
    timeZone: EASTERN_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Weekday and time in Eastern, e.g. "Sun 1:00 PM" -- for a kickoff inside a
 * row, where the week is already known. No ET suffix, so the label stays as
 * short as the cell it sits in; the zone is still pinned.
 */
export function formatWeekdayTime(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  return d.toLocaleString('en-US', {
    timeZone: EASTERN_TIME_ZONE,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * A kickoff in Eastern as weekday and clock time, e.g. "Sun 1:00 PM" -- the
 * Roster tab's game line (UI test batch 10, November 11, 2026, Lewis's Option
 * C markup, drawn like Sleeper's). No zone suffix: the line sits beside the
 * opponent and the whole app is in Eastern.
 */
export function formatKickoff(ts) {
  if (isMissing(ts)) return EM_DASH;
  const d = toDate(ts);
  if (!d) return EM_DASH;
  const day = d.toLocaleDateString('en-US', { timeZone: EASTERN_TIME_ZONE, weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', {
    timeZone: EASTERN_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  });
  return day + ' ' + time;
}

/**
 * The zone the current browser is set to. Returns null on the server,
 * where the answer would be Vercel's UTC rather than anything about the
 * person using the app -- callers should treat null as "don't know yet"
 * and check again after mount.
 */
export function browserTimeZone() {
  if (typeof window === 'undefined') return null;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (err) {
    return null;
  }
}
