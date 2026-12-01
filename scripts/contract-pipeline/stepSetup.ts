// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import { mergeImports, renderSetupProbe, setupProblem, type StepDraft } from './stepAssemble';
import { askStep } from './stepAsk';
import type { StepBuildOptions } from './stepBuild';
import { setupPrompt, type StepFailure } from './stepPrompts';
import { runScratch } from './stepScratch';

export const setupReply = z.strictObject({
	imports: z.array(z.string().min(8).max(400)).max(30),
	setup: z.string().max(20_000)
});

/** Step 1: ask for the imports and shared fixtures until the empty file loads. */
export async function buildSetup(options: StepBuildOptions): Promise<StepDraft> {
	const empty: StepDraft = { imports: [], setup: '', bodies: new Map() };
	const top = mergeImports(options.skeleton.imports).join('\n');
	let failure: StepFailure | undefined;
	for (let attempt = 1; attempt <= (options.attempts ?? 4); attempt++) {
		const prompt = setupPrompt(options.rows, top, failure);
		const request = { step: 'setup', attempt, prompt };
		const reply = await askStep(options.ask, options.signal, request, setupReply);
		if ('problem' in reply) {
			failure = { previous: failure?.previous ?? '', diagnostic: reply.problem, attempt };
			continue;
		}
		const candidate = { ...empty, imports: reply.data.imports, setup: reply.data.setup };
		const problem = await checkSetup(options, candidate);
		options.record?.({ event: 'step-result', step: 'setup', attempt, ok: !problem, problem });
		if (!problem) return candidate;
		failure = { previous: JSON.stringify(reply.data, null, 1), diagnostic: problem, attempt };
	}
	return empty;
}

async function checkSetup(
	options: StepBuildOptions,
	draft: StepDraft
): Promise<string | undefined> {
	const invalid = setupProblem(draft.setup);
	if (invalid) return invalid;
	return runScratch(options, 'setup', () => renderSetupProbe(options.skeleton, draft));
}
