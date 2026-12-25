// @harness-uid u_cam3wk8pjz
import { createHash } from 'node:crypto';
import type {
	ApprovalCheck,
	ApprovalCheckRequest,
	ApprovalReaders,
	CheckedRecord
} from './checkApproval.types';

const fullId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function sha256(bytes: Buffer): string {
	return createHash('sha256').update(bytes).digest('hex');
}

function attempt(git: ApprovalReaders['git'], args: string[]): Buffer | undefined {
	try {
		return git(['--no-replace-objects', ...args]);
	} catch {
		return undefined;
	}
}

/** The record saved in HEAD; a working-tree or caller-supplied record is never read. */
function committedRecord(
	git: ApprovalReaders['git'],
	approvalPath: string
): CheckedRecord | undefined {
	const bytes = attempt(git, ['cat-file', 'blob', `HEAD:./${approvalPath}`]);
	if (!bytes) return undefined;
	try {
		const record = JSON.parse(bytes.toString('utf8')) as CheckedRecord | null;
		return record && typeof record === 'object' ? record : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The named commit is history only: squash merges drop it, so its absence is accepted and its
 * ancestry is not checked. When Git has it, it must hold the approved bytes.
 */
function commitAgrees(
	git: ApprovalReaders['git'],
	{ commit, sha256: wanted }: CheckedRecord,
	path: string
) {
	if (typeof commit !== 'string' || !fullId.test(commit)) return false;
	if (!attempt(git, ['cat-file', '-e', `${commit}^{commit}`])) return true;
	const bytes = attempt(git, ['cat-file', 'blob', `${commit}:./${path}`]);
	return bytes !== undefined && sha256(bytes) === wanted;
}

/** Approved only while the file in HEAD and on disk both hash to the committed record. */
export function checkApproval(
	{ git, readFile }: ApprovalReaders,
	{ path, approvalPath }: ApprovalCheckRequest
): ApprovalCheck {
	const record = committedRecord(git, approvalPath);
	const disk = readFile(path);
	if (!record || !disk) return { approved: false, reason: 'missing' };
	const saved = attempt(git, ['cat-file', 'blob', `HEAD:./${path}`]);
	const same =
		record.path === path &&
		saved !== undefined &&
		sha256(saved) === record.sha256 &&
		sha256(disk) === record.sha256 &&
		commitAgrees(git, record, path);
	return same ? { approved: true, record } : { approved: false, reason: 'changed', record };
}
