// @harness-uid u_agt5nk2rwx
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { checkApproval } from './checkApproval';
import type { ApprovalCheck, ApprovalCheckRequest } from './checkApproval.types';

function run(root: string, args: string[]): Buffer {
	return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** check-approval over the repository at `root`. */
export function checkApprovalAt(root: string, request: ApprovalCheckRequest): ApprovalCheck {
	const readFile = (path: string) => {
		const file = join(root, path);
		return existsSync(file) ? readFileSync(file) : undefined;
	};
	return checkApproval({ git: (args) => run(root, args), readFile }, request);
}

/** Approving commits, and landing branches take changes through a pull request only. */
export function requireWorkBranch(root: string, Failure: new (message: string) => Error) {
	let branch = '';
	try {
		branch = run(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).toString().trim();
	} catch {
		// Detached HEAD: no branch would keep the commit.
	}
	if (!branch || /^(main|master|hub-finish-batch)$/i.test(branch))
		throw new Failure(
			'approve-on-branch: approving commits approved.json; switch to a work branch first.'
		);
}

/** Commit only the approval record; anything else staged stays staged. Never pushes. */
export function commitApproval(root: string, { path, approvalPath }: ApprovalCheckRequest) {
	const git = (...args: string[]) => run(root, ['--literal-pathspecs', ...args]);
	git('add', '--force', '--', approvalPath);
	if (!git('diff', '--cached', '--name-only', '--', approvalPath).length) return;
	const message = 'chore: record approval of ' + basename(dirname(join(root, path)));
	git('commit', '--quiet', '--only', '-m', message, '--', approvalPath);
}
