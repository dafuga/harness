// @harness-uid u_27pki2cjgo
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { checkApproval as checkCommittedApproval } from '@dafuga01/factory-runtime/modules/checkApproval';
import { ExpectedCliError } from '../../../core/errors';
import type { ApprovalRecord, ApprovalStatus, ApprovalTarget } from './recordApproval.types';

function sha256(bytes: Buffer): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function readAtCommit(root: string, commit: string, path: string): { full: string; bytes: Buffer } {
	try {
		const full = execFileSync('git', ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		const bytes = execFileSync('git', ['show', `${full}:${path}`], {
			cwd: root,
			stdio: ['ignore', 'pipe', 'ignore']
		});
		return { full, bytes };
	} catch {
		throw new ExpectedCliError(`commit not found: ${commit} does not hold ${path}.`);
	}
}

function run(root: string, args: string[]): Buffer {
	return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** Landing branches take changes through a pull request only. */
function requireWorkBranch(root: string) {
	let branch = '';
	try {
		branch = run(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).toString().trim();
	} catch {
		// Detached HEAD: no branch would keep the commit.
	}
	if (!branch || /^(main|master|hub-finish-batch)$/i.test(branch))
		throw new ExpectedCliError(
			'approve-on-branch: approving commits approved.json; switch to a work branch first.'
		);
}

/** Commit only the approval record; anything else staged stays staged. Never pushes. */
function commitRecord({ root, approvalPath, path }: ApprovalTarget) {
	run(root, ['--literal-pathspecs', 'add', '--force', '--', approvalPath]);
	const staged = run(root, [
		'--literal-pathspecs',
		'diff',
		'--cached',
		'--name-only',
		'--',
		approvalPath
	]);
	if (!staged.length) return;
	const message = 'chore: record approval of ' + basename(dirname(join(root, path)));
	run(root, [
		'--literal-pathspecs',
		'commit',
		'--quiet',
		'--only',
		'-m',
		message,
		'--',
		approvalPath
	]);
}

/**
 * Record that `path` at `commit` is approved: writes {commit, path, sha256} to approvalPath and
 * commits that file. `extra` adds string fields (e.g. the plan row hash); it cannot replace the
 * three above.
 */
export function recordApproval(
	target: ApprovalTarget,
	commit: string,
	extra: Record<string, string> = {}
): ApprovalRecord {
	requireWorkBranch(target.root);
	const { full, bytes } = readAtCommit(target.root, commit, target.path);
	const record: ApprovalRecord = {
		...extra,
		commit: full,
		path: target.path,
		sha256: sha256(bytes)
	};
	writeFileSync(join(target.root, target.approvalPath), `${JSON.stringify(record, null, '\t')}\n`);
	commitRecord(target);
	return record;
}

/** Current only while the file in HEAD and on disk both match the committed approval record. */
export function checkApproval(target: ApprovalTarget): ApprovalStatus {
	const readers = {
		git: (args: string[]) => run(target.root, args),
		readFile: (path: string) => {
			const file = join(target.root, path);
			return existsSync(file) ? readFileSync(file) : undefined;
		}
	};
	const result = checkCommittedApproval(readers, target);
	if (result.approved) return { state: 'current', record: result.record };
	return result.reason === 'missing'
		? { state: 'missing' }
		: { state: 'stale', record: result.record };
}
