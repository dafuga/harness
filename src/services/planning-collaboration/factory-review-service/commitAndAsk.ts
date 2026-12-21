// @harness-uid u_uszbsvztol
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/errors';
import type { AskNotifier, CommitAndAskInput, CommitAndAskResult } from './commitAndAsk.types';

const execFileAsync = promisify(execFile);

function git(root: string, args: string[]): string {
	return execFileSync('git', args, {
		cwd: root,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
}

/** Records alerts instead of sending them (used by --mock and tests). */
export function createFakeAskNotifier(): AskNotifier {
	const sent: AskNotifier['sent'] = [];
	return {
		kind: 'fake',
		sent,
		async alert(item, text) {
			sent.push({ item, text });
		}
	};
}

/** Sends the question to Chief of Staff with `tracker alert <item> "<text>"`. */
export function createTrackerAskNotifier(): AskNotifier {
	const sent: AskNotifier['sent'] = [];
	return {
		kind: 'tracker',
		sent,
		async alert(item, text) {
			await execFileAsync('tracker', ['alert', item, text], { timeout: 60_000 });
			sent.push({ item, text });
		}
	};
}

/** Records a coordinator decision on the item with `tracker note <item> "<text>"` (no question to Chief of Staff). */
export function createTrackerNoteNotifier(): AskNotifier {
	const sent: AskNotifier['sent'] = [];
	return {
		kind: 'tracker-note',
		sent,
		async alert(item, text) {
			await execFileAsync('tracker', ['note', item, text], { timeout: 60_000 });
			sent.push({ item, text });
		}
	};
}

function assertOnlyNamedFilesStaged(root: string, files: string[]): void {
	const named = new Set(files);
	const staged = git(root, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean);
	const unrelated = staged.filter((path) => !named.has(path));
	if (unrelated.length > 0) {
		throw new ExpectedCliError(
			`unrelated changes staged: ${unrelated.join(', ')}. Unstage them before asking for review.`
		);
	}
}

function commitFiles(root: string, files: string[], message: string): string {
	git(root, ['add', '--', ...files]);
	const changed = git(root, ['diff', '--cached', '--name-only', '--', ...files]);
	if (changed.length > 0) git(root, ['commit', '--quiet', '-m', message, '--', ...files]);
	return git(root, ['log', '-1', '--format=%H', '--', ...files]);
}

/**
 * Commit only the named files, then ask Chief of Staff a question naming that commit.
 * Refuses without a tracker item or when anything else is staged. Unchanged files reuse
 * the last commit that touched them.
 */
export async function commitAndAsk(input: CommitAndAskInput): Promise<CommitAndAskResult> {
	const item = input.item?.trim() ?? '';
	if (!item) {
		throw new ExpectedCliError('no item: pass --item <tracker id> to send the review question.');
	}
	assertOnlyNamedFilesStaged(input.root, input.files);
	const commit = commitFiles(input.root, input.files, input.message);
	const text = `${input.question} Commit ${commit}.`;
	await input.notifier.alert(item, text);
	return {
		commit,
		files: input.files,
		item,
		text,
		notifier: input.notifier.kind,
		sent: input.notifier.sent
	};
}
