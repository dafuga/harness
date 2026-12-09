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

/** The id tracker names when it refuses `add` because a similar item is already open. */
function openDuplicateId(error: unknown): string | undefined {
	const stderr = String((error as { stderr?: unknown })?.stderr ?? '');
	if (!stderr.includes('similar item is already open')) return undefined;
	return stderr.match(/\[([a-z0-9]{6})\]/)?.[1];
}

/** Opens a tracker item with `tracker add "<title>: <text>"`, or notes the open duplicate tracker names; returns the id. */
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
				const existing = openDuplicateId(error);
				if (!existing) throw error;
				await run(['note', existing, `${title}: ${text}`]);
				return { stdout: existing };
			});
			const { stdout } = await add;
			const id =
				stdout
					.trim()
					.split(/\s+/)
					.find((word) => /^[a-z0-9]{6}$/.test(word)) ?? stdout.trim();
			const issue = { id, title, text };
			opened.push(issue);
			return issue;
		}
	};
}
