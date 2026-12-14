// @harness-uid u_27pki2cjgo
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
			maxBuffer: 32 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'ignore']
		});
		return { full, bytes };
	} catch {
		throw new ExpectedCliError(`commit not found: ${commit} does not hold ${path}.`);
	}
}

/**
 * Record that `path` at `commit` is approved: writes {commit, path, sha256} to approvalPath.
 * `extra` adds string fields (e.g. the plan row hash); it cannot replace the three above.
 */
export function recordApproval(
	target: ApprovalTarget,
	commit: string,
	extra: Record<string, string> = {}
): ApprovalRecord {
	const { full, bytes } = readAtCommit(target.root, commit, target.path);
	const record: ApprovalRecord = {
		...extra,
		commit: full,
		path: target.path,
		sha256: sha256(bytes)
	};
	writeFileSync(join(target.root, target.approvalPath), `${JSON.stringify(record, null, '\t')}\n`);
	return record;
}

/** An approval is current only while the file still hashes to the approved sha256. */
export function checkApproval(target: ApprovalTarget): ApprovalStatus {
	const approvalFile = join(target.root, target.approvalPath);
	const file = join(target.root, target.path);
	if (!existsSync(approvalFile) || !existsSync(file)) return { state: 'missing' };
	const record = JSON.parse(readFileSync(approvalFile, 'utf8')) as ApprovalRecord;
	const current = record.path === target.path && record.sha256 === sha256(readFileSync(file));
	return { state: current ? 'current' : 'stale', record };
}
