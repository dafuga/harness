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
import { samplePlan, samplePlanUsage } from './support/contractPipelineFixture';

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: vi.fn()
}));

it('rejects invalid concurrency at both command entrypoints before any provider call', async () => {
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
			structured_output: samplePlan,
			total_cost_usd: 0,
			modelUsage: { [model]: {} },
			usage: samplePlanUsage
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
			data: samplePlan,
			model,
			costUsd: 0,
			usage: samplePlanUsage,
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
			{ type: 'result', total_cost_usd: 0, structured_output: samplePlan, session_id: session }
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

it('hands a checked Haiku failure to Sonnet, preserves the check and reports Sonnet failure', async () => {
	const fixture = await moduleTaskFixture();
	const service = new ModuleTaskService(fixture.root);
	const testPath = 'packages/mock/test/h12bs4-contract-evidence/orders.test.ts';
	try {
		const { mkdir } = await import('node:fs/promises');
		await mkdir(join(fixture.root, 'packages/mock/test/h12bs4-contract-evidence'), {
			recursive: true
		});
		await writeFile(join(fixture.root, testPath), 'Harness contract cases await a locked draft');
		await fixture.git.run(['add', testPath]);
		await fixture.git.run(['commit', '-qm', 'test: add generated contract test fixture']);
		const source = await fixture.git.run(['rev-parse', 'HEAD']);
		const input = JSON.parse(await readFile(await fixture.input(), 'utf8'));
		const check = { argv: ['bun', '-e', 'process.exit(1)'] };
		const contracts = {
			exampleTests: [
				{
					state: 'ready',
					caseId: 'ready',
					title: 'order',
					call: 'orders',
					arrange: 'default',
					assert: 'one'
				}
			]
		};
		const models: string[] = [];
		vi.stubEnv('PATH', join(fixture.root, 'fixture-bin') + ':' + process.env.PATH);
		vi.stubEnv('HARNESS_RUN_D_EVIDENCE', '1');
		vi.mocked(taskProcess)
			.mockReset()
			.mockImplementation(async (_argv, run) => {
				models.push(run.model);
				return {
					code: 0,
					stdout: [
						{ type: 'system', subtype: 'init', model: run.model },
						{
							type: 'result',
							total_cost_usd: 0.01,
							structured_output: { status: 'passed', summary: 'Fixture candidate', edits: [] }
						}
					]
						.map((event) => JSON.stringify(event))
						.join('\n')
				};
			});
		const stream = streamBuild(
			{
				root: fixture.root,
				out: fixture.root,
				item: 'test00',
				parallel: 1,
				signal: new AbortController().signal,
				fallbackSonnet: true
			},
			{ id: input.feature, goal: 'Validate orders', tldr: 'Validate orders' },
			source
		);
		stream.locked({
			...input,
			provider: 'claude',
			model: 'claude-haiku-5-5',
			verificationFiles: [testPath],
			instructions: 'Locked\n' + JSON.stringify(contracts),
			check
		});
		await expect(stream.finish()).rejects.toThrow('0/1');
		const { task: haiku } = await service.show(input.id);
		const events = (await readFile(join(fixture.root, 'events.ndjson'), 'utf8'))
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
		expect(events.filter((event) => event.event === 'sonnet-fallback-error')).toEqual([]);
		const { task: sonnet } = await service.show(input.id + '.sonnet');
		expect(haiku.status).toBe('failed');
		expect(sonnet.status).toBe('failed');
		expect(sonnet.check).toEqual(haiku.check);
		expect(sonnet.sourceCommit).toBe(haiku.sourceCommit);
		expect(models).toEqual([
			'claude-haiku-5-5',
			'claude-haiku-5-5',
			'claude-sonnet-5-5',
			'claude-sonnet-5-5'
		]);
		const notifications = (await readFile(join(fixture.root, 'tracker.ndjson'), 'utf8'))
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
		expect(notifications).toEqual(
			expect.arrayContaining([
				['note', 'test00', expect.stringContaining('service.orders')],
				['alert', 'test00', expect.stringContaining('one Sonnet repair')]
			])
		);
	} finally {
		vi.unstubAllEnvs();
		await fixture.dispose();
	}
}, 15_000);
