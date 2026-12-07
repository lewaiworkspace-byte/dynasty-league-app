import { redirect } from 'next/navigation';

/**
 * THE OLD STANDINGS PAGE -- retired December 7, 2026.
 *
 * Lewis: the League tab's Standings box gets a fourth view, Full, carrying
 * what this page showed (every column, sortable), "then remove the old
 * link/page". The route stays only to send old links and bookmarks to the
 * box (app/league, id="standings"), so nothing that still points here breaks.
 */
export default function StandingsPage() {
  redirect('/league#standings');
}
