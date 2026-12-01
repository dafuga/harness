// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import type { ContractsDigestResult } from './contractsDigest';
import type { Draft, Shape } from './pipeline.types';

export const opusReviewVerdictSchema = z.strictObject({
	verdicts: z
		.array(
			z.strictObject({
				id: z.string().trim().min(1).max(150),
				verdict: z.enum(['APPROVE', 'CHANGES']),
				feedback: z.array(z.string().trim().min(1).max(500)).max(12)
			})
		)
		.min(1),
	crossModuleFindings: z.array(z.string().trim().min(1).max(500)).max(20).optional()
});

export type OpusReviewResponse = z.infer<typeof opusReviewVerdictSchema>;

export function opusReviewPrompt(
	digest: ContractsDigestResult,
	round: number,
	expectedUnits: readonly string[]
): string {
	const draftList = expectedUnits.map((id) => `- ${id}: ${digest.draftPaths[id]}`).join('\n');
	const intro =
		round === 1
			? 'Review this minimal batch digest of Sonnet-authored contracts before Haiku builds start.'
			: `Re-review round ${round}: ONLY the flagged modules below were revised by Sonnet. Return verdicts ONLY for these ${expectedUnits.length} module(s).`;
	return [
		intro,
		'You have read-only access to the full contract JSON files listed below. Open any full contract on demand with Read if the digest is ambiguous.',
		'Check both per-module and cross-module quality:',
		'1. Mapping mismatches: consumer uses vs owner provides, [MISSING SHAPE], [SHAPE MISMATCH], [DUPLICATE], or missing shared connections.',
		'2. Unbuildable rows and test lanes: flag any row locked to [node] that requires browser rendering, DOM interaction, clicks, bindable select/input values, or Svelte {:catch} async rejection branches (which SSR render() cannot draw); flag [browser] rows that should be [node].',
		'3. Contract clarity and completeness: concrete inputs/outputs/errors, testable assertions, no contradictory or untestable rows.',
		'Rules:',
		`- Return exactly one verdict entry for each of these ${expectedUnits.length} module IDs: ${expectedUnits.join(', ')}.`,
		'- Use APPROVE with feedback: [] only when the module contract is ready for Haiku to build.',
		'- Use CHANGES with concrete, actionable feedback items naming exact row IDs, lanes, or mapping mismatches when fixes are needed.',
		'',
		'FULL CONTRACT FILES (open on demand):',
		draftList,
		'',
		'MINIMAL CONTRACT DIGEST:',
		digest.text
	].join('\n');
}

export interface SonnetRevisionInput {
	unitId: string;
	draft: Draft;
	feedback: readonly string[];
	sources: Record<string, string>;
	provides: Shape[];
}

export function sonnetRevisionPrompt(input: SonnetRevisionInput): string {
	return [
		`Revise ONLY the contract draft for module "${input.unitId}" to resolve every item of Opus review feedback.`,
		'Return the complete updated contract draft matching the required schema.',
		'Rules:',
		'- Address every feedback item concretely (for example: change evidence.lane from "node" to "browser" for rows that require browser rendering or {:catch}, fix mapping shapes, clarify assertions).',
		'- Preserve module accuracy against the pinned source files below. Do not invent APIs that are not in the source.',
		'- Keep requests: [] unless a peer shape change is strictly required.',
		'',
		'OPUS FEEDBACK:',
		...input.feedback.map((line, i) => `${i + 1}. ${line}`),
		'',
		'CURRENT DRAFT:',
		JSON.stringify(input.draft),
		'',
		'PUBLISHED SHAPES FOR THIS MODULE:',
		JSON.stringify(input.provides),
		'',
		'PINNED SOURCE FILES:',
		JSON.stringify(input.sources)
	].join('\n');
}
