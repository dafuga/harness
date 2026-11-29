// @harness-uid u_5kqddsyad7
import type { TrackerWorktreeAttempt, TrackerWorktreeItem } from './trackerWorktreeRetention.types';

const hour = 3_600_000;

/** Ignored output a build, test run or install recreates. Anything else ignored is kept. */
const recreatableDirectories = new Set([
	'node_modules',
	'.svelte-kit',
	'.cache',
	'.turbo',
	'.vite',
	'.next',
	'.wrangler',
	'dist',
	'build',
	'target',
	'coverage',
	'test-results',
	'playwright-report',
	'__pycache__'
]);

export function recreatableIgnoredPath(path: string): boolean {
	const parts = path.split('/');
	const name = parts.pop();
	// Git ends a directory entry with a slash; a file named like a build directory is not one.
	if (parts.some((part) => recreatableDirectories.has(part))) return true;
	// A linked node_modules is a single entry without the slash; removal leaves its target alone.
	return name === 'node_modules' || name === '.DS_Store' || /\.(pyc|tsbuildinfo)$/.test(name ?? '');
}

/** Why the tracker's own records keep an attempt's checkout, or null when they release it. */
export function trackerWorktreeHold(
	attempt: TrackerWorktreeAttempt,
	items: readonly TrackerWorktreeItem[],
	{ now, graceHours }: { now: number; graceHours: number }
): string | null {
	const { run, token } = attempt;
	if (run.state !== 'finished' || run.ended_at == null) return 'run not finished';
	const own = items.find(({ id }) => id === run.item_id);
	if (!own) return 'item unknown';
	if (own.status !== 'done' && now - run.ended_at < graceHours * hour)
		return 'within the grace period';
	if (leftResumeNote(own, run)) return 'its open item has a resume note from this run';
	// Notes shorten paths, so eight characters of the attempt directory name count.
	const named = new RegExp(`(?<![a-f0-9])${token.slice(0, 8)}`, 'i');
	const holder = items.find((item) => openItem(item) && itemTexts(item).some((t) => named.test(t)));
	return holder ? `named by open item ${holder.id}` : null;
}

/** A handoff may only say "resume from: this worktree", without naming the directory. */
function leftResumeNote(item: TrackerWorktreeItem, run: TrackerWorktreeAttempt['run']) {
	if (!openItem(item)) return false;
	const from = run.started_at ?? run.queued_at ?? 0;
	const until = (run.ended_at ?? from) + hour;
	return item.notes_log.some(({ at, text }) => {
		const written = Date.parse(at);
		return /resume from/i.test(text) && written >= from && written <= until;
	});
}

function openItem({ status, deleted }: TrackerWorktreeItem) {
	return status !== 'done' && !deleted;
}

function itemTexts({ notes, notes_log, question, answer, blocked_reason }: TrackerWorktreeItem) {
	return [notes, question, answer, blocked_reason, ...notes_log.map(({ text }) => text)].filter(
		(text): text is string => typeof text === 'string'
	);
}
