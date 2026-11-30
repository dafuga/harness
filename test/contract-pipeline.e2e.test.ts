import { expect, it, vi } from 'vitest';
import { setTimeout } from 'node:timers/promises';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { taskProcess } from '../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { ModuleTaskService } from '../src/services/agents-providers/ModuleTaskService';
import { runContractPipelineCommand } from '../scripts/contract-pipeline';
import { reviewBenchmark } from '../scripts/contract-pipeline/reviewBenchmark';
import { runCompactBuildCommand } from '../scripts/contract-pipeline/compactBuild';
import { compactTask } from '../scripts/contract-pipeline/compactTask';
import { streamBuild } from '../scripts/contract-pipeline/streamBuild';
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
	await expect(runCompactBuildCommand(['unused', '101'])).rejects.toThrow('workers');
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
		expect(await requestPlan()).toEqual({
			data: draft,
			model,
			costUsd: 0,
			usage,
			sessionId: undefined
		});
		const [argv, input] = vi.mocked(taskProcess).mock.lastCall!;
		const schema = JSON.parse(argv[argv.indexOf('--json-schema') + 1]);
		expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#');
		expect(schema.properties.modules.items.properties.id.pattern).toBeTruthy();
		expect(input.model).toBe('claude-sonnet-5-5');
		expect(JSON.parse(argv[argv.indexOf('--settings') + 1]).env).toEqual({
			DISABLE_PROMPT_CACHING: '1'
		});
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

it('admits locked work before finish and retries a provider exit in the same pool', async () => {
	const fixture = await moduleTaskFixture();
	const service = new ModuleTaskService(fixture.root);
	const model = 'claude-haiku-5-5';
	try {
		const input = JSON.parse(await readFile(await fixture.input(), 'utf8'));
		const stdout = [
			{ type: 'system', subtype: 'init', model },
			{
				type: 'result',
				total_cost_usd: 0,
				structured_output: { status: 'passed', summary: 'MOCK completed', edits: [] }
			}
		]
			.map((event) => JSON.stringify(event))
			.join('\n');
		vi.mocked(taskProcess)
			.mockReset()
			.mockResolvedValueOnce({ code: 1, stdout: '' })
			.mockResolvedValue({ code: 0, stdout });
		const stream = streamBuild(
			{
				root: fixture.root,
				out: fixture.root,
				item: 'test00',
				parallel: 1,
				signal: new AbortController().signal
			},
			{ id: input.feature, goal: 'Validate orders', tldr: 'Validate orders' },
			fixture.source
		);
		stream.locked({ ...input, provider: 'claude', model });
		const deadline = Date.now() + 4_000;
		while (vi.mocked(taskProcess).mock.calls.length < 1 && Date.now() < deadline)
			await setTimeout(20);
		expect(vi.mocked(taskProcess).mock.calls.length).toBeGreaterThan(0);
		await stream.finish();
		const { task } = await service.show(input.id);
		expect(task.status).toBe('review');
		expect(task.attempts).toHaveLength(1);
		expect(task.attempts[0].executions.at(-1)?.failureCause).toBe('provider-error');
		expect(task.sourceCommit).toBe(fixture.source);
	} finally {
		await fixture.dispose();
	}
}, 12_000);

it('resumes the targeted Sonnet writer session with the same warmed system prefix', async () => {
	const model = 'claude-sonnet-5-5';
	const session = '1a32e749-c2bd-4f7c-b731-90bbd86b9112';
	vi.mocked(taskProcess).mockResolvedValue({
		code: 0,
		stdout: [
			{ type: 'system', subtype: 'init', model, session_id: session },
			{ type: 'result', total_cost_usd: 0, structured_output: draft, session_id: session }
		]
			.map((row) => JSON.stringify(row))
			.join('\n')
	});
	await liveAdapters(process.cwd()).model({
		stage: 'self-review',
		prompt: 'MOCK verify your earlier draft',
		resume: session,
		sharedPromptFile: '/mock/frozen-prefix.txt',
		schema: moduleMapSchema,
		effort: 'low',
		budget: 1,
		signal: new AbortController().signal
	});
	const [argv, input] = vi.mocked(taskProcess).mock.lastCall!;
	expect(argv[argv.indexOf('--system-prompt-file') + 1]).toBe('/mock/frozen-prefix.txt');
	expect(argv[argv.indexOf('--resume') + 1]).toBe(session);
	expect(argv).not.toContain('--no-session-persistence');
	expect(JSON.parse(argv[argv.indexOf('--settings') + 1]).env).toEqual({
		CLAUDE_CODE_PROMPT_CACHE_TTL: '5m'
	});
	expect(input.prompt).toBe('MOCK verify your earlier draft');
});

it('keeps the Opus audit outside the benchmark clock', async () => {
	const fixture = await moduleTaskFixture();
	const record = join(fixture.root, 'in-progress.json');
	try {
		vi.mocked(taskProcess).mockClear();
		await writeFile(record, '{}');
		await expect(reviewBenchmark(fixture.root, record)).rejects.toThrow(
			'Wait for the timed benchmark'
		);
		expect(taskProcess).not.toHaveBeenCalled();
	} finally {
		await fixture.dispose();
	}
});
