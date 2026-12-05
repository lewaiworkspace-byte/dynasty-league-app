'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { sheetKindOf } from './SheetHost';
import { staleClick } from '../lib/staleNav';

/**
 * A LINK INSIDE A PAGE -- live speed batch 2, December 3, 2026.
 *
 * Until today every in-page link was a plain <a>, so every tap reloaded the
 * whole app (the sign-in check, the app bar's database call, every script)
 * before the destination's own reads began. AppLink is a next/link where that
 * is safe and a plain <a> where it is not. It decides that from the href
 * alone, so a server page can use it like an <a>.
 *
 * STAYS A PLAIN <a> (and why each matters):
 *   - a link the pop-up sheet opens: /player/<id> (and /mini, /injury),
 *     /team/<id>, /matchup/<week>/<id>, /trades/<id> but not /trades/new, and
 *     /players/claim/<placement>, /players/offer/<player> -- sheetKindOf() in SheetHost.js, the one
 *     list. SheetHost catches a plain click on these in the document; a
 *     next/link would handle the click first and the sheet would never open
 *     (ui-patterns.md).
 *   - /api/ routes, #hash-only links, other sites, and any link with target or
 *     download: the browser has to handle those itself.
 * EVERYTHING ELSE is a next/link with prefetch={false} (data-fetching.md:
 * nothing prefetches a page) and the app bar's five-minute guard
 * (lib/staleNav.js). A link to the page already on screen (a sort, a filter,
 * a sheet opened by ?sheet=) keeps the scroll position (scroll={false}); a
 * link to another page starts at its top, as a full load did.
 *
 * closeDetails: inside a <details> menu, close the menu on the tap. A full
 * load used to close it by drawing a new page; a fast link keeps the DOM, so
 * the menu would stay open over the new list.
 *
 * Inside the sheet's frame nothing changes either way: SheetHost catches every
 * link click there and hands it to the main window.
 */
function plainOnly(href, rest) {
  if (typeof href !== 'string' || href === '') return true;
  if (rest.target || rest.download !== undefined) return true;
  if (href.charAt(0) === '#') return true;
  if (href.charAt(0) !== '/' || href.indexOf('//') === 0) return true;
  if (href.indexOf('/api/') === 0) return true;
  let url;
  try {
    url = new URL(href, 'http://edfl.local');
  } catch (e) {
    return true;
  }
  return Boolean(sheetKindOf(url));
}

export default function AppLink(props) {
  const { href, children, closeDetails, ...rest } = props;
  const pathname = usePathname() || '';
  if (plainOnly(href, rest)) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  const samePage = href.split(/[?#]/)[0] === pathname;
  function onClick(e) {
    if (closeDetails && e.currentTarget && e.currentTarget.closest) {
      const d = e.currentTarget.closest('details');
      if (d) d.removeAttribute('open');
    }
    staleClick(e);
  }
  return (
    <Link href={href} prefetch={false} scroll={!samePage} onClick={onClick} {...rest}>
      {children}
    </Link>
  );
}
