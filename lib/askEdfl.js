import fs from 'fs';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';

/**
 * ASK EDFL -- the AI search box on Settings > Help and feedback.
 * December 14, 2026. Lewis: "Add the AI powered search function to the help
 * and feedback page"; model: "Use Haiku for the model".
 *
 * WHAT IT DOES. An owner types a question; Claude Haiku answers it from the
 * Rule Book and the App User Guide (how-to.md), verbatim from content/library/,
 * and cites the sections it used ("RB 5.17", "Guide 3.2"). The files are read
 * at request time, so a new cut of either document needs no change here. The answer box turns each
 * citation into a link to that section of the Library (#s-<number>), so the
 * owner can read the governing text, which always wins over the answer.
 *
 * WHAT IT DOES NOT DO. It reads no league data -- no rosters, standings, cap
 * figures or contracts -- and writes nothing. The Technical Manual is left out
 * on purpose: it explains how the app is built, not how to play, and with it
 * the prompt passes Haiku's 100K-token price step.
 *
 * COST. The two documents are the cached system prompt. ANTHROPIC_API_KEY is a
 * Vercel environment variable; without it the box says AI answers are not
 * switched on and nothing is sent. The monthly spending cap is set on the key's
 * workspace in the Claude Console -- that is the real cap. The per-person
 * limit below only stops one login from looping the box; it is per server
 * instance and resets when the instance does, so it is not a budget.
 */

export const ASK_MODEL = 'claude-haiku-5-5';
export const ASK_MAX_QUESTION = 500;
const ASK_MAX_TOKENS = 1500;
const PER_HOUR = 30;

const SOURCES = [
  { file: 'rule-book.md', tag: 'RB', title: 'EDFL Rule Book' },
  { file: 'how-to.md', tag: 'Guide', title: 'EDFL App User Guide' },
];

let cachedSystem = null;

function buildSystem() {
  if (cachedSystem) return cachedSystem;
  const dir = path.join(process.cwd(), 'content', 'library');
  const docs = SOURCES.map(function (s) {
    const text = fs.readFileSync(path.join(dir, s.file), 'utf8');
    return '<document title="' + s.title + '" cite_as="' + s.tag + '">\n' + text + '\n</document>';
  }).join('\n\n');
  const instructions = [
    'You answer questions from owners in EDFL, a 10-team dynasty fantasy football league, inside the league app.',
    'Answer only from the two documents below: the Rule Book (the rules) and the App User Guide (how to use the app, tab by tab). The Rule Book governs: where the guide differs from it, the Rule Book is right.',
    'Cite every numbered section you rely on in square brackets: Rule Book sections as [RB 5.17], App User Guide sections as [Guide 3.2]. Use the section numbers exactly as the documents print them.',
    'If the documents do not answer the question, say so plainly and suggest asking the commissioner. Never guess at a rule, a price, a date or a deadline.',
    'You cannot see league data: rosters, standings, scores, cap figures, contracts or anyone\'s team. If the question needs it, say which tab and page of the app to look at, citing the guide section.',
    'Keep answers short: one to three short paragraphs or a short list. Plain text only. No headings, tables or bold.',
  ].join('\n');
  cachedSystem = instructions + '\n\n' + docs;
  return cachedSystem;
}

const recent = new Map();

function overLimit(userId) {
  const now = Date.now();
  const list = (recent.get(userId) || []).filter(function (t) {
    return now - t < 3600000;
  });
  if (list.length >= PER_HOUR) {
    recent.set(userId, list);
    return true;
  }
  list.push(now);
  recent.set(userId, list);
  return false;
}

/**
 * Returns { ok: true, answer } or { ok: false, message }. Never throws: the
 * Server Action that calls it hands the result straight to the page.
 */
export async function askEdfl(userId, rawQuestion) {
  const question = String(rawQuestion || '').trim();
  if (!question) return { ok: false, message: 'Type a question first.' };
  if (question.length > ASK_MAX_QUESTION) {
    return { ok: false, message: 'Keep the question under ' + ASK_MAX_QUESTION + ' characters.' };
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { ok: false, message: 'AI answers are not switched on yet. The manuals above have every rule and how-to.' };
  }
  if (overLimit(userId)) {
    return { ok: false, message: 'That is a lot of questions in an hour. Try again a little later.' };
  }
  let system;
  try {
    system = buildSystem();
  } catch (e) {
    return { ok: false, message: 'The manuals could not be read, so no answer was asked for.' };
  }
  const client = new Anthropic({ apiKey: apiKey, maxRetries: 1, timeout: 45000 });
  try {
    const res = await client.messages.create({
      model: ASK_MODEL,
      max_tokens: ASK_MAX_TOKENS,
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral', ttl: '1h' } }],
      messages: [{ role: 'user', content: question }],
    });
    if (res.stop_reason === 'refusal') {
      return { ok: false, message: 'That question could not be answered here. Try rewording it.' };
    }
    const answer = res.content
      .filter(function (b) {
        return b.type === 'text';
      })
      .map(function (b) {
        return b.text;
      })
      .join('')
      .trim();
    if (!answer) return { ok: false, message: 'No answer came back. Try again.' };
    return { ok: true, answer: answer, cut: res.stop_reason === 'max_tokens' };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      return { ok: false, message: 'Too many questions at once. Try again in a minute.' };
    }
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return { ok: false, message: 'AI answers are switched off right now (the key was refused).' };
    }
    if (e instanceof Anthropic.APIError && e.status === 400 && /credit|spend|limit|billing/i.test(String(e.message))) {
      return { ok: false, message: 'AI answers have reached this month\'s spending cap.' };
    }
    return { ok: false, message: 'No answer could be fetched. Check your connection and try again.' };
  }
}
