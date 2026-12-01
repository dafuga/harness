// @harness-uid u_h2cj5iwl23
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { z } from 'zod';
import type {
	ModuleTask,
	TaskRunInput,
	TaskRunner,
	TaskUsage
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { expectedModel, liveAdapters, matchesModel } from './liveAdapters';
import {
	assertionOperands,
	assertLockedCases,
	generatedContractTest,
	prepareAssertionCases
} from './contractAssertionCases';
import { compactTaskPrompt } from './compactTaskPrompt';
import { stepRunner } from './stepRunner';
import { stepBuildEnabled } from './stepTask';
import { redactSecrets } from '../../src/utils/agents-providers/redactSecrets';
import { appendEvent } from './pipelineArtifacts';
import type { ModelResult } from './pipeline.types';

const reply = z.strictObject({
	status: z.enum(['passed', 'failed']),
	summary: z.string().min(1).max(500),
	edits: z
		.array(z.strictObject({ file: z.number().int().nonnegative(), content: z.string() }))
		.max(64)
});

export function compactTask(
	task: ModuleTask,
	out: string,
	budget: number,
	fallbackDiagnostic?: string
): TaskRunner {
	return {
		async run(input) {
			const stage = task.model === 'claude-sonnet-5-5' ? 'build-sonnet' : 'build';
			const buildModel = expectedModel(stage);
			if (input.provider !== 'claude' || !matchesModel(input.model, buildModel))
				throw new Error('Compact module task expected ' + buildModel + '.');
			const completion = input.prompt.startsWith('Harness completion check:');
			if (stage === 'build' && !completion && stepBuildEnabled(task))
				return stepRunner(task, out, input);
			const generated = generatedContractTest(task.verificationFiles);
			const lockedCases = await prepareAssertionCases(task, input.cwd);
			const operands = generated
				? assertionOperands(await readFile(resolve(input.cwd, generated), 'utf8'))
				: [];
			const existingTests = new Set(task.verificationFiles);
			const allowed = generated
				? task.module.files.filter((path) => !existingTests.has(path) || path === generated)
				: task.module.files;
			const files = await ownedSource(input.cwd, allowed);
			const references =
				generated && !completion
					? await readReferenceTests(
							input.cwd,
							[...existingTests].filter((path) => path !== generated)
						)
					: [];
			const started = Date.now();
			appendEvent(out, {
				event: 'build-model-start',
				buildModel,
				unit: task.module.id,
				completion,
				atMs: started
			});
			const model = await liveAdapters(input.cwd)
				.model({
					stage,
					effort: input.intelligence === 'low' ? 'low' : 'medium',
					unit: task.module.id,
					schema: reply,
					prompt: compactTaskPrompt(task, input, files, references, completion, fallbackDiagnostic),
					budget,
					signal: input.signal
				})
				.catch((error: unknown) => {
					appendEvent(out, {
						event: 'build-model-error',
						buildModel,
						unit: task.module.id,
						completion,
						atMs: Date.now(),
						durationMs: Date.now() - started,
						providerLimit: error instanceof Error && error.message.includes('provider limit'),
						reason: safeReason(error instanceof Error ? error.message : 'Unknown model error')
					});
					throw error;
				});
			const result = reply.parse(model.data);
			const reason = safeReason(result.summary);
			const retainForCheck = Boolean(
				generated &&
				!completion &&
				result.status === 'failed' &&
				result.edits.length === 1 &&
				files[result.edits[0].file]?.name === generated
			);
			appendEvent(out, {
				event: 'build-model',
				buildModel,
				atMs: Date.now(),
				durationMs: Date.now() - started,
				unit: task.module.id,
				completion,
				model: model.model,
				usage: model.usage,
				costUsd: model.costUsd,
				status: result.status,
				reason,
				proposedEdits: result.edits.length,
				retainForCheck
			});
			if (!completion && result.status === 'failed' && !retainForCheck)
				throw new Error(buildModel + ' declined the assertion draft: ' + reason);
			if (
				input.prompt.startsWith('Harness completion check: security-review') &&
				result.edits.length
			)
				throw new Error('A read-only compact review attempted edits.');
			for (const edit of result.edits) {
				const path = files[edit.file]?.name;
				if (generated && path === generated) assertLockedCases(edit.content, lockedCases, operands);
				if (generated && !completion && path !== generated)
					throw new Error(
						'An existing-module contract write may edit only its new assertion test.'
					);
			}
			if (result.status === 'passed' || retainForCheck)
				await applyEdits(input, files, result.edits);
			return {
				provider: 'claude',
				model: input.model,
				intelligence: input.intelligence,
				reportedModel: model.model,
				usage: compactUsage(model),
				text: JSON.stringify({
					status: retainForCheck ? 'candidate-ready' : result.status,
					authorStatus: result.status,
					summary: reason
				})
			};
		}
	};
}

async function ownedSource(cwd: string, files: string[]) {
	const root = await realpath(cwd);
	return Promise.all(
		files.map(async (name, file) => {
			const path = resolve(root, name);
			if (
				!path.startsWith(root + sep) ||
				(await realpath(path)) !== path ||
				!(await lstat(path)).isFile()
			)
				throw new Error('Compact task requires a regular owned file: ' + name);
			return { file, name, text: await readFile(path, 'utf8') };
		})
	);
}

async function readReferenceTests(cwd: string, paths: string[]) {
	return (await ownedSource(cwd, paths)).map(({ name, text }) => ({
		name,
		text: text.slice(0, 12_000)
	}));
}

function safeReason(text: string): string {
	return redactSecrets(text).replace(/\s+/g, ' ').trim().slice(0, 520);
}

async function applyEdits(
	input: TaskRunInput,
	files: Awaited<ReturnType<typeof ownedSource>>,
	edits: z.infer<typeof reply>['edits']
) {
	const seen = new Set<number>();
	for (const { file } of edits) {
		if (!files[file] || seen.has(file))
			throw new Error('Haiku returned an unknown or duplicate file index.');
		seen.add(file);
	}
	input.signal.throwIfAborted();
	for (const { file, content } of edits)
		await writeFile(resolve(input.cwd, files[file].name), content, 'utf8');
}

function compactUsage(model: ModelResult): TaskUsage | undefined {
	const usage = model.usage;
	if (!usage) return;
	return {
		inputTokens:
			usage.input_tokens +
			(usage.cache_creation_input_tokens ?? 0) +
			(usage.cache_read_input_tokens ?? 0),
		outputTokens: usage.output_tokens,
		cacheReadTokens: usage.cache_read_input_tokens ?? null,
		cacheWriteTokens: usage.cache_creation_input_tokens ?? null,
		reportedCostUsd: model.costUsd
	};
}
