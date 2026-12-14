import { z } from 'zod';
import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';
import type { TransportDetail, UiPartFailureStage } from './factoryRunUiPartTesterErrors.types';

export type { UiPartFailureStage };

const STAGE_REMEDIATION: Record<UiPartFailureStage, string> = {
	input: 'invalid tester input or run directory; verify part, target, planCommit, and outDir',
	schema: 'input or bundle schema mismatch; verify prepared-targets, ui-part-code, and module-test-result',
	proof: 'proof or digest mismatch; re-run module tests and verify plan, code, row, and screenshot digests',
	bundle: 'generated Svelte bundle invalid or transfer failed; check files JSON, src paths, and data-part markers',
	compile: 'Svelte compilation failed; fix syntax or TypeScript errors in generated component code',
	host: 'host or transport gate failed; run on the configured render host or check tracker ssh, HARNESS_UI_TEST_REPO, and unset META_API_KEY',
	'remote-runner': 'remote runner failed; check remote repo checkout, pinned planCommit, and remote tester setup',
	render: 'browser render or capture failed; check Chromium availability, component mount, and viewport capture'
} as const;

const TRANSPORT_STAGE_RULES: readonly [RegExp, UiPartFailureStage][] = [
	[/^Transport step failed: run-remote$/, 'remote-runner'],
	[/^Transport step failed: push-plan-commit$/, 'host'],
	[/^Transport step failed: push-bundle$/, 'bundle'],
	[/^(?:Returned |Missing returned |Copied screenshot |Wrong (?:judge rows|code digest|plan digest|module )|Missing module test result|Module tests did not pass)/, 'proof'],
	[/^(?:Prepared row |Transport input is not an object|UI part code lacks files)/, 'schema'],
	[/^(?:UI part code |Missing UI part code|Credential-shaped code|Bundle file |Invalid Svelte path|(?:Duplicate|Unexpected|Missing) bundle file|Stage dir|Staged digest|Plan manifest drift)/, 'bundle'],
	[/^(?:Invalid |Credential-shaped |No prepared targets|Missing or ambiguous part|Wrong (?:prepared path|component)|Run directory is unsafe|Local repo root)/, 'input'],
	[/^(?:Transport |Host bypass|Delete flag|Force flag|Live runner|META_API_KEY|TRACKER_RUN_ID|Remote repo dir)/, 'host']
];

export function transportErrorDetail(error: unknown): { text?: string; meta?: TransportDetail } {
	if (!(error instanceof Error) || (error as { code?: string }).code !== 'UI_PART_TRANSPORT_FAILED') return {};
	const { transportStep, exitCode, stderr } = error as Error & TransportDetail;
	if (typeof transportStep === 'string' && typeof exitCode === 'number') {
		const snippet = typeof stderr === 'string' && stderr ? ` stderr=${stderr}` : '';
		return { text: `step=${transportStep} exit=${exitCode}${snippet}`, meta: { transportStep, exitCode, stderr } };
	}
	const reason = redactUiPartTransportText(error.message);
	return reason ? { text: reason } : {};
}

export function stageError(
	stage: UiPartFailureStage,
	prefixed = false,
	detail?: { text?: string; meta?: TransportDetail }
): Error {
	const suffix = detail?.text ? ` (${detail.text})` : '';
	const msg = `UI part verification failed [stage=${stage}]: ${STAGE_REMEDIATION[stage]}${suffix}`;
	return Object.assign(new Error(prefixed ? `PART_REVIEW_FAILED: ${msg}` : msg), {
		code: 'PART_REVIEW_FAILED',
		stage,
		...detail?.meta
	});
}

export function classifyTransportError(error: unknown): UiPartFailureStage {
	if (!(error instanceof Error) || (error as { code?: string }).code !== 'UI_PART_TRANSPORT_FAILED') return 'host';
	return TRANSPORT_STAGE_RULES.find(([pattern]) => pattern.test(error.message))?.[1] ?? 'host';
}

function normalizeReviewFailure(error: Error, fallback: UiPartFailureStage, state?: string): Error {
	if (!('stage' in error)) Object.assign(error, { stage: fallback });
	if (fallback === 'render' && state && !error.message.includes('state=')) {
		error.message = `${error.message} (state="${state}")`;
	}
	return error;
}

function formatZodFailure(error: z.ZodError): Error {
	const issue = error.issues[0];
	const detail = issue ? `${issue.path.join('.') || 'root'}: ${issue.message}` : '';
	return stageError('schema', false, detail ? { text: redactUiPartTransportText(detail) } : undefined);
}

export function normalizeDirectError(error: unknown, fallback: UiPartFailureStage, state?: string): Error {
	if (error instanceof Error && (error as { code?: string }).code === 'PART_REVIEW_FAILED') {
		return normalizeReviewFailure(error, fallback, state);
	}
	if (error instanceof z.ZodError) return formatZodFailure(error);
	if (error instanceof SyntaxError) {
		const detail = redactUiPartTransportText(error.message);
		const targetStage = fallback === 'input' || fallback === 'bundle' ? 'bundle' : fallback;
		return stageError(targetStage, false, detail ? { text: `invalid JSON: ${detail}` } : undefined);
	}
	const reason = error instanceof Error ? redactUiPartTransportText(error.message) : '';
	const detail =
		fallback === 'render' ? [state ? `state="${state}"` : '', reason].filter(Boolean).join(', ') : reason;
	return stageError(fallback, false, detail ? { text: detail } : undefined);
}

export function requireUiPartTesterProof(
	condition: unknown,
	stage: UiPartFailureStage,
	reason?: string
): asserts condition {
	if (!condition) {
		throw stageError(stage, false, reason ? { text: redactUiPartTransportText(reason) } : undefined);
	}
}
