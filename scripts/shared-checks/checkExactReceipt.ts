// @harness-uid u_sbz3zzk4fx
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { z } from 'zod';
import type { CheckOutcome } from './checkExecution.types';
import type { CandidateTree, CheckPlan } from './sharedCheck.types';

export const exactReceiptPrefix = 'HARNESS_EXACT_CHECK_V1 ';

const receipt = z.object({
	planId: z.string(),
	workerHost: z.string().regex(/^[a-zA-Z0-9.-]+$/),
	status: z.literal('passed'),
	mode: z.literal('focused'),
	base: z.string(),
	testedCommit: z.string(),
	tree: z.string(),
	elapsedMs: z.number().nonnegative(),
	workerRssBytes: z.number().int().positive(),
	checks: z.array(
		z.object({
			id: z.string(),
			key: z.string().regex(/^[a-f0-9]{64}$/),
			source: z.enum(['executed', 'local-cache']),
			log: z.string().optional(),
			ms: z.number().nonnegative().optional()
		})
	)
});

export function exactPlanId(plan: CheckPlan): string | undefined {
	if (
		plan.mode !== 'focused' ||
		plan.importsChecked !== true ||
		!plan.checks.length ||
		[...(plan.setup ?? []), ...plan.checks].some(
			(check) =>
				check.browser ||
				/(?:native|xcode|check:ios|check:desktop)/i.test(
					[check.id, check.cwd, ...check.command].join(' ')
				)
		)
	)
		return;
	return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

export function verifiedExactReceipt(
	output: string,
	candidate: CandidateTree,
	plan: CheckPlan,
	planId: string
): CheckOutcome | undefined {
	const lines = output.split(/\r?\n/).filter((line) => line.startsWith(exactReceiptPrefix));
	if (lines.length !== 1) return;
	let parsed: unknown;
	try {
		parsed = JSON.parse(lines[0]!.slice(exactReceiptPrefix.length));
	} catch {
		return;
	}
	const { success, data } = receipt.safeParse(parsed);
	if (
		!success ||
		data.workerHost.split('.')[0]?.toLowerCase() === hostname().split('.')[0]?.toLowerCase() ||
		data.base !== candidate.base ||
		data.testedCommit !== candidate.commit ||
		data.tree !== candidate.tree ||
		data.planId !== planId ||
		data.checks.length !== plan.checks.length ||
		!plan.checks.every((check, index) => check.id === data.checks[index]?.id)
	)
		return;
	return data;
}
