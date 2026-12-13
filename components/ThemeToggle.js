'use client';

import { useEffect, useState } from 'react';

/**
 * THE THEME SWITCH.
 *
 * WHAT CHANGED AND WHY. The previous control was a single button printing the
 * theme you would switch TO -- it said "Dark" while you were in light. That is
 * a coin-flip to read, and it cost a real round of this project: the app bar
 * said DARK, the page was light, and the conclusion was that a deploy had not
 * landed. This shows BOTH positions with the live one filled. Nothing to infer.
 *
 * WHAT DID NOT CHANGE, and must not:
 *   - the storage key is still 'edfl-theme', still 'light' | 'dark';
 *   - the attribute is still data-theme on <html>;
 *   - the pre-paint inline script in app/layout.js is what sets the attribute
 *     on first load. This component never runs before paint and must not try
 *     to -- reading the attribute in an effect is deliberate.
 *   - it lives on the LEFT of the app bar (ruling, September 7).
 *
 * AUTO (UI test batch 74, December 13, 2026; Lewis: "add a third option to
 * match the phone or desktop setting"). Auto is simply NO stored value: the
 * pre-paint script in app/layout.js already follows the device, live, when
 * 'edfl-theme' is absent. Choosing Auto removes the key and sets the attribute
 * from prefers-color-scheme once; the layout script's listener does the rest.
 * Before this there was no way back to following the phone once overridden.
 *
 * theme === null is the pre-hydration state. It renders a same-sized invisible
 * placeholder rather than nothing, so the bar does not reflow when it mounts.
 */
export default function ThemeToggle() {
  // 'auto' | 'light' | 'dark'
  const [theme, setTheme] = useState(null);

  useEffect(function () {
    let s = null;
    try {
      s = localStorage.getItem('edfl-theme');
    } catch (e) {
      s = null;
    }
    setTheme(s === 'light' || s === 'dark' ? s : 'auto');
  }, []);

  function choose(next) {
    if (next === theme) return;
    const d = document.documentElement;
    try {
      if (next === 'auto') localStorage.removeItem('edfl-theme');
      else localStorage.setItem('edfl-theme', next);
    } catch (e) {
      // Storage blocked (private window, blocked site data). The theme still
      // changes for this visit; it just will not survive a reload.
    }
    if (next === 'auto') {
      const light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      d.setAttribute('data-theme', light ? 'light' : 'dark');
    } else {
      d.setAttribute('data-theme', next);
    }
    setTheme(next);
  }

  if (theme === null) {
    return <span className="edfl-themeswitch is-placeholder" aria-hidden="true" />;
  }

  const options = [
    { key: 'auto', label: 'Auto' },
    { key: 'light', label: 'Light' },
    { key: 'dark', label: 'Dark' },
  ];

  return (
    <div className="edfl-themeswitch set-seg" role="group" aria-label="Colour theme">
      {options.map(function (o) {
        return (
          <button
            key={o.key}
            type="button"
            className={theme === o.key ? 'edfl-themebtn is-on' : 'edfl-themebtn'}
            aria-pressed={theme === o.key}
            onClick={function () {
              choose(o.key);
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
