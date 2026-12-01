// @harness-uid u_h2cj5iwl23
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	ModuleTask,
	TaskRunInput,
	TaskRunResult
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { appendEvent } from './pipelineArtifacts';
import type { StepDraft } from './stepAssemble';
import { runStepTask } from './stepTask';

type Stored = { imports: string[]; setup: string; bodies: [string, string][] };

/**
 * Module-task runner for the step chain. The first round builds every row. A repair round after a
 * failed declared check keeps the proven rows and asks again only for rows the check output names.
 */
export async function stepRunner(
	task: ModuleTask,
	out: string,
	input: TaskRunInput
): Promise<TaskRunResult> {
	const state = join(out, 'step-state', task.module.id + '.json');
	const repair = input.prompt.includes('The worker ran the declared check');
	const kept = repair ? await keptRows(state, input.prompt) : undefined;
	const started = Date.now();
	const result = await runStepTask({
		task,
		cwd: input.cwd,
		out,
		signal: input.signal,
		effort: input.intelligence === 'low' ? 'low' : 'medium',
		kept
	});
	await mkdir(join(out, 'step-state'), { recursive: true, mode: 0o700 });
	const stored: Stored = { ...result.draft, bodies: [...result.draft.bodies] };
	await writeFile(state, JSON.stringify(stored), { mode: 0o600 });
	const failed = result.failed.map(({ name, diagnostic }) => ({ name, diagnostic }));
	appendEvent(out, {
		event: 'step-build',
		unit: task.module.id,
		atMs: Date.now(),
		durationMs: Date.now() - started,
		rows: result.outcomes.length,
		failedRows: failed.length,
		calls: result.calls,
		costUsd: result.costUsd,
		repair
	});
	return {
		provider: 'claude',
		model: input.model,
		intelligence: input.intelligence,
		reportedModel: input.model,
		usage: {
			inputTokens: result.inputTokens,
			outputTokens: result.outputTokens,
			cacheReadTokens: null,
			cacheWriteTokens: null,
			reportedCostUsd: result.costUsd
		},
		text: JSON.stringify({
			status: failed.length || result.assembly ? 'candidate-ready' : 'passed',
			summary: failed.length
				? 'Rows without a passing step check: ' + JSON.stringify(failed).slice(0, 1_500)
				: (result.assembly ?? 'Every locked row passed its own step check.')
		})
	};
}

async function keptRows(state: string, prompt: string): Promise<StepDraft | undefined> {
	const stored = await readFile(state, 'utf8').then(
		(text) => JSON.parse(text) as Stored,
		() => undefined
	);
	if (!stored) return;
	const named = stored.bodies.filter(([name]) => prompt.includes(name));
	if (!named.length) return;
	const bodies = new Map(stored.bodies.filter(([name]) => !prompt.includes(name)));
	return { imports: stored.imports, setup: stored.setup, bodies };
}
