import { expect, it, vi } from 'vitest';
import { taskProcess } from '../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { liveAdapters } from '../scripts/contract-pipeline/liveAdapters';
import { moduleMapSchema } from '../scripts/contract-pipeline/pipelineSchemas';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: vi.fn()
}));

const draft = {
	modules: [{ id: 'example.unit', responsibility: 'Format an example.', dependencies: [] }]
};
const usage = { input_tokens: 43, output_tokens: 19, cache_read_input_tokens: 7 };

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
