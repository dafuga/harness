// @harness-uid u_27pki2cjgo
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as approval from '@dafuga01/factory-runtime/modules/approvalGit';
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

/**
 * Record that `path` at `commit` is approved: writes {commit, path, sha256} to approvalPath and
 * commits it. `extra` adds string fields (e.g. the plan row hash); it cannot replace those three.
 */
export function recordApproval(
	target: ApprovalTarget,
	commit: string,
	extra: Record<string, string> = {}
): ApprovalRecord {
	approval.requireWorkBranch(target.root, ExpectedCliError);
	const { full, bytes } = readAtCommit(target.root, commit, target.path);
	const record: ApprovalRecord = {
		...extra,
		commit: full,
		path: target.path,
		sha256: sha256(bytes)
	};
	writeFileSync(join(target.root, target.approvalPath), `${JSON.stringify(record, null, '\t')}\n`);
	approval.commitApproval(target.root, target);
	return record;
}

/** Current only while the file in HEAD and on disk both match the committed approval record. */
export function checkApproval(target: ApprovalTarget): ApprovalStatus {
	const result = approval.checkApprovalAt(target.root, target);
	if (result.approved) return { state: 'current', record: result.record };
	return { state: result.reason === 'missing' ? 'missing' : 'stale', record: result.record };
}
