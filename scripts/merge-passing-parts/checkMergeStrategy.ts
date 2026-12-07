// @harness-uid u_l3l6g4i566
// @harness-uid u_mp915merge
import { z } from 'zod';
import type { MergeMode, PullRequestInfo } from './mergeParts.types';

const oid = z.string().regex(/^[0-9a-f]{40}$/);

const focusedCheckReceiptSchema = z.object({
	schemaVersion: z.literal(1),
	status: z.literal('passed'),
	mode: z.literal('focused'),
	commit: oid,
	testedCommit: oid.optional(),
	base: oid,
	tree: oid,
	checks: z.array(z.object({ id: z.string().min(1) })).min(1)
});

const loopLabels = new Set(['loop', 'harness:loop', 'regression-loop']);

export function pickMergeMode(pr: PullRequestInfo, hasLoopNotes: boolean): MergeMode {
	if (hasLoopNotes) return 'merge';
	if (pr.labels.some((label) => loopLabels.has(label.toLowerCase()))) return 'merge';
	return 'squash';
}

export function verifyFocusedReceipt(
	output: string | undefined,
	expected: { head: string; base: string; tree: string }
): { ok: boolean; reason?: string } {
	if (!output?.trim()) return { ok: false, reason: 'Focused check produced no JSON receipt.' };
	const line = output.trim().split('\n').at(-1) ?? '';
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(line);
	} catch {
		return { ok: false, reason: 'Focused check output is not valid JSON.' };
	}
	const parsed = focusedCheckReceiptSchema.safeParse(parsedJson);
	if (!parsed.success) {
		return {
			ok: false,
			reason: `Focused check receipt invalid: ${parsed.error.issues[0]?.message}`
		};
	}
	const receipt = parsed.data;
	const commitMatches =
		receipt.commit === expected.head &&
		(!receipt.testedCommit || receipt.testedCommit === expected.head);
	if (!commitMatches || receipt.base !== expected.base || receipt.tree !== expected.tree) {
		return { ok: false, reason: 'Focused check receipt does not match rebased commit/base/tree.' };
	}
	return { ok: true };
}
