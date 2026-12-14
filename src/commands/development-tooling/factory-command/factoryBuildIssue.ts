// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FactoryBuildIssue, FactoryIssueOpener } from './factoryBuild.types';

const execFileAsync = promisify(execFile);

/** Records items instead of opening them (used by --mock and tests). */
export function createFakeIssueOpener(): FactoryIssueOpener {
	const opened: FactoryBuildIssue[] = [];
	return {
		kind: 'fake',
		opened,
		async open(title, text) {
			const issue = { id: `fake-${opened.length + 1}`, title, text };
			opened.push(issue);
			return issue;
		}
	};
}

/** The open item tracker names when it refuses `add` as similar; `same` only when its title starts with ours. */
function openDuplicate(error: unknown, title: string): { id: string; same: boolean } | undefined {
	const stderr = String((error as { stderr?: unknown })?.stderr ?? '');
	if (!/similar item is already open|similar Tracker work already exists/i.test(stderr)) {
		return undefined;
	}
	const match = stderr.match(/\[([a-z0-9]{6})\] ([^\n]*)/);
	return match ? { id: match[1], same: match[2].startsWith(`${title}:`) } : undefined;
}

/** Opens a tracker item with `tracker add "<title>: <text>"`, or notes the open duplicate for the same part; returns the id. */
export function createTrackerIssueOpener(
	run: (args: string[]) => Promise<{ stdout: string }> = (args) =>
		execFileAsync('tracker', args, { timeout: 60_000 })
): FactoryIssueOpener {
	const opened: FactoryBuildIssue[] = [];
	return {
		kind: 'tracker',
		opened,
		async open(title, text) {
			const add = run([
				'add',
				`${title}: ${text}`,
				'--owner',
				'harness build factory',
				'--agent',
				'harness'
			]).catch(async (error: unknown) => {
				const existing = openDuplicate(error, title);
				if (!existing) throw error;
				if (!existing.same) return { stdout: 'not-filed', unrelated: existing.id };
				await run(['note', existing.id, `${title}: ${text}`]);
				return { stdout: existing.id };
			});
			const { stdout, unrelated } = (await add) as { stdout: string; unrelated?: string };
			const out = stdout.trim();
			const id = out.match(/\[([a-z0-9]{6})\]/)?.[1] ?? out;
			const note = unrelated ? ` (tracker refused it as similar to unrelated [${unrelated}])` : '';
			const issue = { id, title, text: `${text}${note}` };
			opened.push(issue);
			return issue;
		}
	};
}
