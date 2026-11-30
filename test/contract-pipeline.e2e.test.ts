import { expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { taskProcess } from '../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { ModuleTaskService } from '../src/services/agents-providers/ModuleTaskService';
import { runContractPipelineCommand } from '../scripts/contract-pipeline';
import { runCompactBuildCommand } from '../scripts/contract-pipeline/compactBuild';
import { compactTask } from '../scripts/contract-pipeline/compactTask';
import { liveAdapters } from '../scripts/contract-pipeline/liveAdapters';
import { moduleMapSchema } from '../scripts/contract-pipeline/pipelineSchemas';
import { moduleTaskFixture } from './support/moduleTaskFixture';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: vi.fn()
}));

const draft = {
	modules: [{ id: 'example.unit', responsibility: 'Format an example.', dependencies: [] }]
};
const usage = { input_tokens: 43, output_tokens: 19, cache_read_input_tokens: 7 };

it('rejects invalid concurrency at both command entrypoints before any provider call', async () => {
	vi.mocked(taskProcess).mockClear();
	await expect(
		runContractPipelineCommand([
			'--item',
			'test00',
			'--out',
			'unused',
			'--budget-usd',
			'1',
			'--parallel',
			'0',
			'example.unit'
		])
	).rejects.toThrow('--parallel must be an integer');
	await expect(runCompactBuildCommand(['unused', '51'])).rejects.toThrow('workers');
	expect(taskProcess).not.toHaveBeenCalled();
});

function finish(model: string) {
	const events = [
		{ type: 'system', subtype: 'init', model },
		{
			type: 'result',
			subtype: 'success',
			structured_output: draft,
			total_cost_usd: 0,
			modelUsage: { [model]: {} },
			usage
		}
	];
	vi.mocked(taskProcess).mockImplementation(async (argv) => {
		const schema = JSON.parse(argv[argv.indexOf('--json-schema') + 1]);
		if (schema.$schema !== 'http://json-schema.org/draft-07/schema#')
			return { code: 1, stdout: '' };
		return { code: 0, stdout: events.map((event) => JSON.stringify(event)).join('\n') };
	});
}

function requestPlan() {
	return liveAdapters(process.cwd()).model({
		stage: 'plan',
		prompt: 'MOCK contract plan',
		schema: moduleMapSchema,
		budget: 1,
		signal: new AbortController().signal
	});
}

it.each(['claude-sonnet-5-5', 'claude-sonnet-5-5-20261101'])(
	'sends a supported Claude schema and records the reported model %s',
	async (model) => {
		finish(model);
		expect(await requestPlan()).toEqual({ data: draft, model, costUsd: 0, usage });
		const [argv, input] = vi.mocked(taskProcess).mock.lastCall!;
		const schema = JSON.parse(argv[argv.indexOf('--json-schema') + 1]);
		expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#');
		expect(schema.properties.modules.items.properties.id.pattern).toBeTruthy();
		expect(input.model).toBe('claude-sonnet-5-5');
	}
);

it('rejects a result from another model family even when its draft passes the schema', async () => {
	finish('claude-haiku-5-5-20261101');
	await expect(requestPlan()).rejects.toThrow('Claude ran a different model.');
});

it('sends Haiku only the locked contract and owned source, and rejects extra file indexes', async () => {
	const fixture = await moduleTaskFixture();
	try {
		const service = new ModuleTaskService(fixture.root);
		await service.feature({ id: 'checkout', goal: 'Validate checkout', tldr: 'Validate orders' });
		const { task } = await service.add(JSON.parse(await readFile(await fixture.input(), 'utf8')));
		const model = 'claude-haiku-5-5';
		vi.mocked(taskProcess).mockResolvedValue({
			code: 0,
			stdout: [
				JSON.stringify({ type: 'system', subtype: 'init', model }),
				JSON.stringify({
					type: 'result',
					total_cost_usd: 0,
					structured_output: {
						status: 'passed',
						summary: 'MOCK proposed edit',
						edits: [{ file: 8, content: '' }]
					}
				})
			].join('\n')
		});
		await expect(
			compactTask(task, fixture.root, 1).run({
				provider: 'claude',
				model,
				intelligence: 'medium',
				cwd: fixture.root,
				prompt: 'UNRELATED WORKSPACE CONTEXT',
				signal: new AbortController().signal
			})
		).rejects.toThrow('unknown or duplicate file index');
		const [argv, input] = vi.mocked(taskProcess).mock.lastCall!;
		expect(input.prompt).toContain('src/orders.ts');
		expect(input.prompt).toContain(task.wantedContract.responsibility);
		expect(input.prompt).not.toContain('UNRELATED WORKSPACE CONTEXT');
		expect(argv[argv.indexOf('--tools') + 1]).toBe('');
	} finally {
		await fixture.dispose();
	}
});
