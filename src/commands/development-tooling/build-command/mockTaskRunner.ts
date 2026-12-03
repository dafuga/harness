// @harness-uid u_kw7hf3onif
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { TaskRunner } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

const mockTest = "import { test } from 'vitest';\n\ntest('MOCK', () => {});\n";

/**
 * Scripted edits for a MOCK change build: HARNESS_BUILD_MOCK_EDITS names a JSON file of path to
 * new content. An edit is written only in the task whose brief gives that path to edit in place.
 */
async function mockEdits(prompt: string, env: typeof process.env): Promise<[string, string][]> {
	if (!env.HARNESS_BUILD_MOCK_EDITS) return [];
	const edits = JSON.parse(await readFile(env.HARNESS_BUILD_MOCK_EDITS, 'utf8')) as object;
	return Object.entries(edits as Record<string, string>).filter(([path]) =>
		prompt.includes(`Edit this file in place: ${path}.`)
	);
}
/** Offline code worker for build tests: writes each verification file and makes no model call. */
export function mockTaskRunner(files: string[], env = process.env): TaskRunner | undefined {
	if (env.HARNESS_BUILD_MOCK_RUNNER !== '1') return undefined;
	if (env.NODE_ENV === 'production')
		throw new ExpectedCliError('The MOCK build runner is refused in production.');
	console.error('MOCK build runner: no model is called.');
	return {
		run: async (input) => {
			const written = files.map((file) => [file, mockTest]);
			for (const [file, content] of [...written, ...(await mockEdits(input.prompt, env))]) {
				await mkdir(dirname(join(input.cwd, file)), { recursive: true });
				await writeFile(join(input.cwd, file), content);
			}
			return {
				provider: input.provider,
				model: input.model,
				intelligence: input.intelligence,
				text: 'MOCK build worker',
				reportedModel: 'MOCK',
				usage: {
					inputTokens: 0,
					outputTokens: 0,
					cacheReadTokens: 0,
					cacheWriteTokens: 0,
					cacheWriteLongTokens: 0,
					reportedCostUsd: 0
				}
			};
		}
	};
}
