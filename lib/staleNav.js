/**
 * THE APP BAR'S AGE -- live speed batch 2, December 3, 2026 (moved here from
 * components/SectionNav.js, where batch 1 wrote it, so every fast link shares
 * one clock).
 *
 * A next/link tap swaps only the page; the app bar (root layout) is not
 * redrawn, so its compliance dot and windows pills are what they were at the
 * last full page load. staleClick() turns a fast-link tap into a full load once
 * the bar is five minutes old, so the bar is never older than that when an
 * owner moves between pages (navigation.md). Do not raise the limit without
 * weighing the pills: a red windows pill an owner never sees is the failure
 * this guards.
 *
 * Client-side only: the module is evaluated once per full page load in the
 * browser, which is exactly when the bar was drawn. On the server it is inert.
 */
const BAR_DRAWN_AT = typeof window === 'undefined' ? 0 : Date.now();
const BAR_MAX_AGE_MS = 5 * 60 * 1000;

// A plain click on a fast link whose bar is too old: let the browser load the
// page whole, so the bar is drawn again. next/link skips its own navigation
// when the click's default is prevented, so this takes over the click
// entirely. Modified clicks (new tab, new window) are left to the browser.
export function staleClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (Date.now() - BAR_DRAWN_AT < BAR_MAX_AGE_MS) return;
  e.preventDefault();
  window.location.assign(e.currentTarget.href);
}
