'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Re-reads the League page every minute while a regular-season week is being
 * played, so the playoff points-for race keeps up with the games without a
 * reload (Lewis, December 13, 2026: "have the playoff picture keep updating
 * the points for"). Drawn only while the race is live; it does nothing while
 * the tab is hidden, and refreshes at once when the owner comes back to it.
 */
const EVERY_MS = 60000;

export default function LiveRefresh() {
  const router = useRouter();
  useEffect(function () {
    let last = Date.now();
    function tick() {
      if (document.visibilityState !== 'visible') return;
      last = Date.now();
      router.refresh();
    }
    const t = setInterval(tick, EVERY_MS);
    function onShow() {
      if (document.visibilityState === 'visible' && Date.now() - last >= EVERY_MS) tick();
    }
    document.addEventListener('visibilitychange', onShow);
    return function () {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [router]);
  return null;
}
