// @harness-uid u_rw64iex44n
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
	TaskRunInput,
	TaskRunResult
} from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskPublicEvent } from '../ModuleTaskRunnerAdapter.types';
import { ModuleTaskRunError } from '../ModuleTaskRunnerAdapter.types';
import type { CodexTaskSelection } from './codexTaskCommand.types';

const effortSuffix = /-(?:low|medium|high|xhigh|max)$/;
const geminiQuotaPattern = /quota|rate.?limit|resource_exhausted|429/i;

export function agyModelSlug(model: string, effort?: string): string {
	const base = model.replace(/^antigravity-/i, '');
	const chosen = effort && effort.length > 0 ? effort : 'medium';
	return effortSuffix.test(base) ? base : `${base}-${chosen}`;
}

export function geminiTaskCommand(selection: CodexTaskSelection): string[] {
	const model = agyModelSlug(selection.model, selection.intelligence);
	const resume = selection.session?.resume ? ['--resume', selection.session.resume] : [];
	return [
		resolveAgyExecutable(),
		'--dangerously-skip-permissions',
		'--model',
		model,
		'--settings',
		JSON.stringify({ useG1Credits: false, modelProvider: '' }),
		'--output-format',
		'stream-json',
		...resume
	];
}

export function completeGeminiTask(
	events: TaskPublicEvent[],
	code: number,
	input: TaskRunInput
): TaskRunResult {
	const terminal = [...events].reverse().find((event) => event.type === 'result');
	const outcome = terminal?.geminiResult;
	if (code !== 0 || outcome?.status !== 'SUCCESS') throw geminiFailureError(outcome);
	const reported = events.find((event) => event.type === 'init')?.init?.model ?? null;
	return {
		provider: input.provider,
		model: input.model,
		intelligence: input.intelligence,
		reportedModel: reported,
		text: (outcome.response ?? '').slice(-16000)
	};
}

function geminiFailureError(outcome: TaskPublicEvent['geminiResult']): ModuleTaskRunError {
	const message = outcome?.error ?? outcome?.response ?? '';
	const quotaRejected = geminiQuotaPattern.test(message);
	return Object.assign(
		new ModuleTaskRunError(
			quotaRejected
				? 'Gemini quota exhausted.'
				: 'Gemini task failed; inspect CLI authentication, permissions or model access.'
		),
		{ quotaRejected }
	);
}

export function resolveAgyExecutable(): string {
	const local = join(homedir(), '.local', 'bin', 'agy');
	return existsSync(local) ? local : 'agy';
}
