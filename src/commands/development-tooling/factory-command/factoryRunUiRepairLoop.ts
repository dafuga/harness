export type UiVisualRepairTriggerStep = 'test-part-and-eye-review' | 'run-test-factory';

export interface UiVisualRepairRound {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	kind: 'visual-repair' | 'transport-retry';
	failingPart?: string;
	reason: string;
	effort?: 'medium' | 'high';
	outcome: 'passed' | 'failed';
}

export interface UiVisualRepairBrief {
	round: number;
	triggerStep: UiVisualRepairTriggerStep;
	failingPart?: string;
	findings: string;
	previousCode: string;
	effort: 'medium' | 'high';
}

const CODE_OR_VISUAL_RE =
	/Eye review hard check failed|Eye review rejected|Invalid rendered part|Required page content|Unsupported or invalid pinned component|Generated target does not preserve|consoleErrors=|pageerror@|Rendered card without|Duplicate page title|Missing <h1>|overflow\/clip outside card|Cut-off text|Empty visible/i;

const INFRA_OR_TRANSPORT_RE =
	/\[stage=host\]|\[stage=input\]|Transport step failed: push-|timed out|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|E_MODEL_LIMIT|Remote out dir already exists|Browser worker failed|page-open|\bssh\b/i;

const MAX_VISUAL_REPAIR_ROUNDS = 3;
const MAX_TRANSPORT_RETRIES = 1;

export function extractVisualFindings(error: string): string {
	const stderrIdx = error.indexOf('stderr=');
	const core = stderrIdx >= 0 ? error.slice(stderrIdx + 'stderr='.length).replace(/\)\s*$/, '') : error;
	return core.trim().slice(0, 1400);
}

export function classifyVisualRepairFailure(error: string): {
	kind: 'visual-repair' | 'transport-retry';
	failingPart?: string;
	findings: string;
} {
	const findings = extractVisualFindings(error);
	const partMatch = /\bpart="([^"]+)"/.exec(findings) ?? /\bpart="([^"]+)"/.exec(error);
	const failingPart = partMatch?.[1];
	if (CODE_OR_VISUAL_RE.test(error)) {
		return { kind: 'visual-repair', failingPart, findings };
	}
	if (INFRA_OR_TRANSPORT_RE.test(error)) {
		return { kind: 'transport-retry', failingPart, findings };
	}
	return { kind: 'visual-repair', failingPart, findings };
}

export function buildVisualRepairPrompt(brief: UiVisualRepairBrief): string {
	const targetLabel = brief.failingPart ? `"${brief.failingPart}"` : 'the failing part';
	return [
		`VISUAL / EYE-REVIEW REPAIR ROUND ${brief.round} (triggered by ${brief.triggerStep}).`,
		`The previous build passed code-part checks but FAILED real browser rendering / eye review on ${targetLabel}.`,
		`Repair ONLY ${targetLabel} to fix EVERY exact finding below; keep every other file in ui-part-code verbatim.`,
		'Do NOT loosen or remove any required binding, route, or design section—fix the actual layout, CSS, sizing, overflow, or state rendering.',
		`Exact browser / eye-review findings:\n${brief.findings}`,
		brief.previousCode
			? `Previous ui-part-code to repair (data only):\n${brief.previousCode.slice(0, 24000)}`
			: ''
	]
		.filter(Boolean)
		.join('\n');
}

export function isVisualRepairTriggerStep(stepId: string): stepId is UiVisualRepairTriggerStep {
	return stepId === 'test-part-and-eye-review' || stepId === 'run-test-factory';
}

export async function runUiVisualRepairLoop(input: {
	triggerStep: UiVisualRepairTriggerStep;
	initialError: string;
	bag: Record<string, unknown>;
	runStep: (stepId: string) => Promise<{ failed: boolean; error?: string }>;
}): Promise<{ recovered: boolean; rounds: UiVisualRepairRound[]; lastError?: string }> {
	const rounds: UiVisualRepairRound[] = [];
	let currentError = input.initialError;
	const firstClass = classifyVisualRepairFailure(currentError);

	if (firstClass.kind === 'transport-retry') {
		for (let attempt = 1; attempt <= MAX_TRANSPORT_RETRIES; attempt++) {
			const retry = await input.runStep(input.triggerStep);
			rounds.push({
				round: attempt,
				triggerStep: input.triggerStep,
				kind: 'transport-retry',
				failingPart: firstClass.failingPart,
				reason: firstClass.findings.slice(0, 300),
				outcome: retry.failed ? 'failed' : 'passed'
			});
			if (!retry.failed) return { recovered: true, rounds };
			currentError = retry.error ?? currentError;
		}
		return { recovered: false, rounds, lastError: currentError };
	}

	const replaySteps =
		input.triggerStep === 'run-test-factory'
			? ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review', 'land-wave', 'run-test-factory']
			: ['code-part', 'run-module-unit-tests', 'test-part-and-eye-review'];

	for (let round = 1; round <= MAX_VISUAL_REPAIR_ROUNDS; round++) {
		const classified = classifyVisualRepairFailure(currentError);
		if (classified.kind === 'transport-retry') {
			const retry = await input.runStep(input.triggerStep);
			rounds.push({
				round,
				triggerStep: input.triggerStep,
				kind: 'transport-retry',
				failingPart: classified.failingPart,
				reason: classified.findings.slice(0, 300),
				outcome: retry.failed ? 'failed' : 'passed'
			});
			if (!retry.failed) {
				delete input.bag._uiVisualRepair;
				return { recovered: true, rounds };
			}
			currentError = retry.error ?? currentError;
			continue;
		}

		const effort: 'medium' | 'high' = round === MAX_VISUAL_REPAIR_ROUNDS ? 'high' : 'medium';
		const brief: UiVisualRepairBrief = {
			round,
			triggerStep: input.triggerStep,
			failingPart: classified.failingPart,
			findings: classified.findings,
			previousCode: typeof input.bag['ui-part-code'] === 'string' ? input.bag['ui-part-code'] : '',
			effort
		};
		input.bag._uiVisualRepair = brief;

		let roundFailed = false;
		let roundError: string | undefined;
		for (const stepId of replaySteps) {
			const stepRes = await input.runStep(stepId);
			if (stepRes.failed) {
				roundFailed = true;
				roundError = stepRes.error ?? `${stepId} failed`;
				break;
			}
		}

		rounds.push({
			round,
			triggerStep: input.triggerStep,
			kind: 'visual-repair',
			failingPart: classified.failingPart,
			reason: classified.findings.slice(0, 300),
			effort,
			outcome: roundFailed ? 'failed' : 'passed'
		});

		if (!roundFailed) {
			delete input.bag._uiVisualRepair;
			return { recovered: true, rounds };
		}
		currentError = roundError ?? currentError;
	}

	delete input.bag._uiVisualRepair;
	return { recovered: false, rounds, lastError: currentError };
}
