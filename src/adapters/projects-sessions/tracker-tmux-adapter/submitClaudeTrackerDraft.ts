// @harness-uid u_fyf7e7kyi5
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerTmuxPane } from '../TrackerTmuxAdapter.types';
import type { ClaudeComposer } from './submitClaudeTrackerDraft.types';
import { geminiPromptPlaceholder } from '../../../services/projects-sessions/watchdog-pane-service/geminiPaneComposer';

const escape = '\u001b';
const control = new RegExp(escape + '\\[[0-9;:]*m', 'g');
const rule = /^─{8}/u;
/** How Claude Code shows a long paste in its composer; a very long one shows as several. */
const pasteMark = /\[Pastedtext#\d+(?:\+\d+lines)?\]/u;
const pollMs = 250;
const resendAfterMs = 5_000;
/** Stays inside the shortest delivery deadline, 15 seconds. */
const limitMs = 12_000;
const enterLimit = 2;

/**
 * Submit a message already typed into an empty Claude or Antigravity composer. The CLI may read text and Enter that
 * arrive together as one paste, so Enter goes separately, only once the box shows this message, and
 * again if it is still there after five seconds. Any other text in the box is never submitted.
 */
export async function submitClaudeTrackerDraft(
	message: string,
	effects: {
		capture: () => Promise<TrackerTmuxPane | undefined>;
		submit: (draft: TrackerTmuxPane) => Promise<boolean>;
		working: (pane: TrackerTmuxPane['pane']) => boolean;
		confirmed?: (pane: TrackerTmuxPane['pane']) => boolean;
		allowCollapsed?: boolean;
		gemini?: boolean;
	},
	signal: AbortSignal
): Promise<boolean> {
	const end = Date.now() + limitMs;
	let enters = 0;
	let enteredAt = 0;
	while (Date.now() < end) {
		await delay(pollMs, undefined, { signal });
		const current = await effects.capture();
		if (!current) return false;
		const composer = claudeDraft(current.pane, message, {
			gemini: effects.gemini === true,
			allowCollapsed: effects.allowCollapsed ?? !effects.confirmed
		});
		if (
			enters &&
			(effects.confirmed
				? effects.confirmed(current.pane)
				: accepted(composer, () => effects.working(current.pane)))
		)
			return true;
		if (composer !== 'ours' || !enterDue(enters, enteredAt)) continue;
		// A pane that changed since this capture refuses the key; the next poll looks again.
		if (!(await effects.submit(current))) continue;
		enters++;
		enteredAt = Date.now();
	}
	return false;
}

/** After an Enter, the message is in once the box is empty or Claude works without it. */
function accepted(composer: ClaudeComposer, working: () => boolean): boolean {
	return composer === 'empty' || (composer !== 'ours' && working());
}

function enterDue(enters: number, enteredAt: number): boolean {
	return enters === 0 || (enters < enterLimit && Date.now() - enteredAt >= resendAfterMs);
}

/** Find the lines between the two rules around the cursor. */
export function claudeComposerBox(lines: readonly string[], y: number, prompt = '❯') {
	let top = Math.min(y, lines.length - 1);
	while (top > 0 && !(lines[top].startsWith(prompt) && rule.test(lines[top - 1]))) top--;
	const bottom = lines.findIndex((line, index) => index > top && rule.test(line));
	return top > 0 && bottom > y ? { top, bottom } : null;
}

export function claudeDraft(
	pane: TrackerTmuxPane['pane'],
	message: string,
	options: { gemini?: boolean; allowCollapsed?: boolean } = {}
): ClaudeComposer {
	const { gemini = false, allowCollapsed = true } = options;
	const lines = pane.screen?.replace(control, '').split('\n') ?? [];
	const box = claudeComposerBox(lines, pane.y, gemini ? '>' : '❯');
	if (!box) return 'unknown';
	const { top, bottom } = box;
	if (emptyComposer(pane, box, lines[top], { gemini, allowCollapsed })) return 'empty';
	const draft = unspaced(lines.slice(top, bottom).join('').slice(1));
	return matchesClaudeDraft(draft, unspaced(message), gemini, allowCollapsed) ? 'ours' : 'other';
}

function matchesClaudeDraft(
	draft: string,
	expected: string,
	gemini: boolean,
	allowCollapsed: boolean
) {
	return !gemini && allowCollapsed ? holdsOnly(draft, expected) : draft === expected;
}

/** An empty box keeps the cursor at its start, even while it shows a suggestion. */
function emptyComposer(
	{ x, y }: TrackerTmuxPane['pane'],
	{ top, bottom }: { top: number; bottom: number },
	firstLine: string,
	{ gemini, allowCollapsed }: { gemini: boolean; allowCollapsed: boolean }
) {
	if (x !== 2 || y !== top || bottom !== top + 1) return false;
	const prompt = firstLine.slice(1).trim();
	if (gemini) return !prompt || geminiPromptPlaceholder(firstLine);
	return allowCollapsed || !prompt || /^Press up to edit (?:your )?queued messages?$/i.test(prompt);
}

/** The box shows the whole message, or pastes with any typed remainder taken from it in order. */
function holdsOnly(draft: string, message: string): boolean {
	const typed = draft.split(pasteMark);
	if (typed.length === 1) return draft === message;
	let from = 0;
	return typed.every((part) => {
		const at = message.indexOf(part, from);
		from = at + part.length;
		return at !== -1;
	});
}

function unspaced(text: string): string {
	return text.replace(/\s+/gu, '');
}
