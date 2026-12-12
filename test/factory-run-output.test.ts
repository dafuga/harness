import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import {
	liveModelCaller,
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

afterEach(() => {
	vi.restoreAllMocks();
});

function fakeCodex(output: string) {
	const adapter = new BoundedCommandAdapter();
	const run = adapter.run.bind(adapter);
	const calls: string[][] = [];
	const schemas: unknown[] = [];
	const paths: string[] = [];
	vi.spyOn(BoundedCommandAdapter.prototype, 'run').mockImplementation(
		async (command, args = [], options = {}) => {
			expect(command).toBe('codex');
			if (args.join(' ') === 'login status')
				return { code: 0, stderr: 'Logged in using ChatGPT', stdout: Buffer.alloc(0) };
			calls.push(args);
			const i = args.indexOf('--output-schema');
			if (i >= 0) {
				const path = args[i + 1];
				paths.push(path);
				expect(statSync(path).mode & 0o777).toBe(0o600);
				schemas.push(JSON.parse(readFileSync(path, 'utf8')));
			}
			const out = args.indexOf('--output-last-message');
			expect(out).toBeGreaterThan(0);
			writeFileSync(args[out + 1], output);
			const script = "console.log(JSON.stringify({type:'turn.completed'}))";
			return run(process.execPath, ['-e', script], { onSpawn: options.onSpawn });
		}
	);
	return { calls, schemas, paths, caller: liveModelCaller(process.cwd()) };
}

const label = 'plan-sections output: page main sections';
function sections(output: string) {
	const cli = fakeCodex(output);
	const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
	const step = spec.steps.find((s) => s.id === 'plan-sections')!;
	const tally = { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] };
	const call = paidStepModel(
		{ spec, tally, ledger: runLedger(spec), caller: cli.caller },
		step,
		undefined,
		{ [label]: 'stale' }
	);
	return { ...cli, run: () => call({ prompt: 'Plan sections', facts: {} }) };
}

it('constrains the real section response at the CLI and still validates it locally', async () => {
	const part = {
		id: 'inbox',
		title: 'Inbox',
		content: 'Open items',
		componentName: 'Inbox',
		sharedDependencies: ['Badge'],
		path: 'src/Inbox.svelte',
		test: 'shows count',
		rows: ['1', { text: 'Inbox' }],
		hash: 'a'.repeat(64)
	};
	const data = { [label]: [part] };
	const { run, calls, schemas, paths } = sections(JSON.stringify(data));
	await expect(run()).resolves.toEqual(data);
	expect(calls[0]).toContain('--output-schema');
	expect(schemas).toEqual([
		expect.objectContaining({
			type: 'object',
			additionalProperties: false,
			required: [label],
			properties: {
				[label]: expect.objectContaining({
					type: 'array',
					minItems: 1,
					items: expect.objectContaining({
						type: 'object',
						additionalProperties: false,
						required: Object.keys(part),
						properties: {
							id: { type: 'string' },
							title: { type: 'string' },
							content: { type: 'string' },
							componentName: expect.objectContaining({ type: 'string' }),
							sharedDependencies: { type: 'array', items: { type: 'string' } },
							path: expect.objectContaining({ type: 'string' }),
							test: expect.any(Object),
							rows: expect.any(Object),
							hash: expect.any(Object)
						}
					})
				})
			}
		})
	]);
	expect(existsSync(paths[0])).toBe(false);
});

it.each([
	['  ', 'empty output'],
	['private reply', 'invalid JSON'],
	['```json\n{}\n```', 'invalid JSON'],
	[JSON.stringify({ [label]: [] }), 'schema mismatch (1 issue'],
	[
		JSON.stringify({ [label]: [{ id: 'private', title: 'private', private: 'private' }] }),
		'content'
	]
])('classifies invalid response %# without including model output', async (output, reason) => {
	const { run, calls, paths } = sections(output);
	const error = await run().catch((e: Error) => e);
	expect(error).toMatchObject({ code: 'E_MODEL_OUTPUT', message: expect.stringContaining(reason) });
	expect(String(error)).not.toContain('private');
	expect(calls).toHaveLength(1);
	expect(paths.some((path) => existsSync(path))).toBe(false);
});

it('never exposes dynamic keys or Zod messages and preserves text and open maps', async () => {
	const { caller, calls } = fakeCodex('{"private-key":false}');
	const request = {
		stepId: 'check',
		model: 'gpt-6-luna',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'Check'
	};
	const schema = z.record(z.string(), z.string({ error: 'private reason' }));
	await expect(caller({ ...request, schema })).rejects.toMatchObject({
		code: 'E_MODEL_OUTPUT',
		message: expect.not.stringContaining('private')
	});
	await expect(
		caller({ ...request, outputMode: 'text', schema: z.string() })
	).resolves.toMatchObject({ data: '{"private-key":false}' });
	for (const args of calls) expect(args).not.toContain('--output-schema');
});

it('retains the three actual responsive captures even with older review input declarations', async () => {
	const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
	const step = spec.steps.find((s) => s.id === 'review-crops')!;
	const boards = ['wide', 'medium', 'small'].map((id, i) => ({
		id,
		width: 1280 - i * 320,
		height: 900,
		png: 'iVBORw0KGgo' + i
	}));
	const facts = {
		'union bounding box crops': {
			inbox: { artboardId: 'wide', batchId: 'batch-1', x: 1, y: 0, width: 20, height: 30 },
			Badge: { artboardId: 'small', batchId: 'batch-1', x: 2, y: 4, width: 30, height: 40 }
		},
		'artboard captures': boards,
		'rendered artboard': boards[0],
		'layout crops': [{ id: 'unused' }]
	};
	const tally = { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] };
	const caller = vi.fn(async () => ({ data: {}, model: 'gpt-6-luna', costUsd: 0 }));
	await paidStepModel(
		{ spec, tally, ledger: runLedger(spec), caller },
		step
	)({ prompt: 'Review', facts });
	expect(caller).toHaveBeenCalledWith(
		expect.objectContaining({
			images: boards.map((b) => b.png),
			prompt: expect.stringContaining('small')
		})
	);
	expect(caller).not.toHaveBeenCalledWith(
		expect.objectContaining({ prompt: expect.stringMatching(/iVBOR|unused/) })
	);
});

it('constrains both review arrays and leaves picture production to the step', async () => {
	const label = z.string().min(1);
	const verdict = z.enum(['pass', 'fail']);
	const review = z.strictObject({
		id: label,
		artboardId: label,
		batchId: label,
		status: verdict,
		issues: z.array(z.string())
	});
	const batch = z.strictObject({ batchId: label, verdict, notes: label });
	const schema = z.strictObject({
		'vision-checked crops': z.array(review),
		'crop batch verdicts': z.array(batch)
	});
	const data = {
		'vision-checked crops': [
			{ id: 'header', artboardId: 'hub-tablet', batchId: 'batch-1', status: 'pass', issues: [] },
			{ id: 'Badge', artboardId: 'hub-phone', batchId: 'batch-1', status: 'pass', issues: [] }
		],
		'crop batch verdicts': [
			{ batchId: 'batch-1', verdict: 'pass', notes: 'No clipped text or overlap in either box' }
		]
	};
	const { caller, schemas } = fakeCodex(JSON.stringify(data));
	const request = {
		stepId: 'review-crops',
		model: 'gpt-6-luna',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'Review crops',
		schema
	};
	await expect(caller(request)).resolves.toMatchObject({ data });
	expect(schemas).toEqual([
		expect.objectContaining({ required: Object.keys(data), additionalProperties: false })
	]);
	expect(JSON.stringify(schemas)).not.toContain('multi-size responsive pictures');
});
