// @harness-uid u_zzhfinmq4s
import type {
	ModuleExecutionInput,
	PipelineModuleContract,
	PipelinePlan,
	PipelineRung
} from './taskPipeline.types';

export const DEFAULT_WORKER_RUNG: PipelineRung = {
	provider: 'claude',
	model: 'claude-haiku-5-5',
	intelligence: 'medium'
};

export const ESCALATED_WORKER_RUNG: PipelineRung = {
	provider: 'claude',
	model: 'claude-sonnet-5-5',
	intelligence: 'medium'
};

export const CONTRACT_WRITER_RUNG: PipelineRung = {
	provider: 'claude',
	model: 'claude-sonnet-5-5',
	intelligence: 'medium'
};

export const CONTRACT_REVIEWER_RUNG: PipelineRung = {
	provider: 'claude',
	model: 'claude-sonnet-5-5',
	intelligence: 'medium'
};

export const CONTRACT_SPOT_CHECK_RUNG: PipelineRung = {
	provider: 'claude',
	model: 'claude-opus-5-5',
	intelligence: 'medium'
};

export const CONTRACT_SPOT_CHECK_EVERY = 10;
export const MAX_MODULE_ATTEMPTS = 3;
export const TRIAGE_AFTER_FAILURES = 2;

export function shouldOpusSpotCheck(contractNumber: number): boolean {
	return contractNumber > 0 && contractNumber % CONTRACT_SPOT_CHECK_EVERY === 0;
}

export function rungForAttempt(attemptNumber: number): PipelineRung {
	if (attemptNumber <= TRIAGE_AFTER_FAILURES) return DEFAULT_WORKER_RUNG;
	return ESCALATED_WORKER_RUNG;
}

export function shouldRunTriage(failedAttempts: number): boolean {
	return failedAttempts === TRIAGE_AFTER_FAILURES;
}

export function buildModulePrompt(input: ModuleExecutionInput): string {
	const sections = [
		`Feature: ${input.feature} (Tracker ${input.trackerItem})`,
		`Module ${input.module.id}: ${input.module.title} (unit: ${input.module.unit})`,
		`Attempt: ${input.attemptNumber} on ${input.host} using ${input.rung.model}`,
		`Owner files:\n${input.module.ownerFiles.map((f) => `- ${f}`).join('\n') || '- (see contract)'}`,
		`Test files:\n${input.module.testFiles.map((f) => `- ${f}`).join('\n') || '- (add focused unit test)'}`,
		`Wanted contract:\n${JSON.stringify(input.module.wantedContract, null, 2)}`,
		'Rules: Edit only ownerFiles and testFiles. Keep every file <= 220 lines, functions <= 55 lines, complexity <= 10. Commit and push your passing branch, then run tracker done with "commit: <sha>" in the note.'
	];
	if (input.previousFailure) {
		sections.push(`Previous attempt failure (capped):\n${capText(input.previousFailure, 2400)}`);
	}
	if (input.triageHint) {
		sections.push(`One-shot triage hint:\n${capText(input.triageHint, 1200)}`);
	}
	return sections.join('\n\n');
}

export function buildTriagePrompt(
	module: PipelineModuleContract,
	failures: readonly string[]
): string {
	const failureBlock = failures
		.slice(-2)
		.map((text, index) => `Failure ${index + 1}:\n${capText(text, 1800)}`)
		.join('\n\n');
	return [
		`Stateless triage for module ${module.id} (${module.title}) after 2 failed worker attempts.`,
		`Owner files: ${module.ownerFiles.join(', ')}`,
		`Contract summary: ${capText(JSON.stringify(module.wantedContract), 1800)}`,
		failureBlock,
		'Reply with strict JSON only: {"action":"escalate"|"retry-with-hint"|"contract-gap","hint":"<= 200 char actionable guidance"}.'
	].join('\n\n');
}

export function buildIntegrationReviewPrompt(
	plan: PipelinePlan,
	landedCommits: readonly { moduleId: string; commit: string }[]
): string {
	const list = landedCommits.map((entry) => `- ${entry.moduleId}: ${entry.commit}`).join('\n');
	return [
		`Stateless final integration review for feature ${plan.feature} (Tracker ${plan.trackerItem}).`,
		`Landed modules (${landedCommits.length}/${plan.modules.length}):\n${list}`,
		'Reply with strict JSON only: {"approved":true|false,"summary":"<= 240 char integration verdict"}.'
	].join('\n\n');
}

export function capText(text: string, maxChars: number): string {
	if (text.length <= maxChars) return text;
	return `...[truncated]...\n${text.slice(-maxChars)}`;
}
