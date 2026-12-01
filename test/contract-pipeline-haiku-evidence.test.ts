import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { taskProcess } from '../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import type {
	ModuleTask,
	TaskRunInput
} from '../src/repositories/agents-providers/ModuleTaskRepository.types';
import { compactTask } from '../scripts/contract-pipeline/compactTask';
import { pendingContractCase } from '../scripts/contract-pipeline/contractAssertionCases';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: vi.fn()
}));

const model = 'claude-haiku-5-5';
const owner = 'packages/mock/src/owner.ts';
const baseline = 'packages/mock/test/owner.test.ts';
const generated = 'packages/mock/test/h12bs4-contract-evidence/owner.test.ts';
const body = [
	'// @harness-contract-cases ["h12bs4 contract ready #ready"]',
	"import { expect, test } from 'vitest';",
	"test('h12bs4 contract ready #ready', () => expect(2).toBe(2));",
	''
].join('\n');

async function fixture(cwd: string) {
	for (const [path, value] of [
		[owner, 'export const value = 2;'],
		[baseline, '// REFERENCE_FIXTURE'],
		[generated, pendingContractCase]
	]) {
		await mkdir(dirname(join(cwd, path)), { recursive: true });
		await writeFile(join(cwd, path), value);
	}
	const task = {
		module: { id: 'owner', files: [owner, baseline, generated] },
		verificationFiles: [baseline, generated],
		wantedContract: { responsibility: 'Expose a value.' },
		instructions:
			'Locked\n' +
			JSON.stringify({
				exampleTests: [
					{
						caseId: 'ready',
						state: 'ready',
						title: 'Ready value',
						call: 'value',
						arrange: 'Default fixture',
						assert: 'Returns 2'
					}
				]
			})
	} as ModuleTask;
	const input: TaskRunInput = {
		cwd,
		prompt: '',
		provider: 'claude',
		model,
		intelligence: 'medium',
		signal: new AbortController().signal
	};
	return { task, input };
}

function response(edits: { file: number; content: string }[]) {
	vi.mocked(taskProcess).mockResolvedValue({
		code: 0,
		stdout: [
			{ type: 'system', subtype: 'init', model },
			{
				type: 'result',
				total_cost_usd: 0.01,
				structured_output: {
					status: 'failed',
					summary: 'Vitest execution is unavailable to this author.',
					edits
				}
			}
		]
			.map((row) => JSON.stringify(row))
			.join('\n')
	});
}

it('keeps a valid proposed assertion test for the actual verifier when Haiku marks it unverified', async () => {
	const cwd = await mkdtemp(join(tmpdir(), 'harness-haiku-candidate-'));
	try {
		const { task, input } = await fixture(cwd);
		response([{ file: 1, content: body }]);
		await expect(compactTask(task, cwd, 0.4).run(input)).resolves.toMatchObject({ model });
		expect(await readFile(join(cwd, generated), 'utf8')).toBe(body);
		expect(await readFile(join(cwd, baseline), 'utf8')).toBe('// REFERENCE_FIXTURE');
		expect(vi.mocked(taskProcess).mock.lastCall?.[1].prompt).toContain('REFERENCE_FIXTURE');
		response([]);
		await expect(compactTask(task, cwd, 0.4).run(input)).rejects.toThrow(
			'Vitest execution is unavailable'
		);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});
