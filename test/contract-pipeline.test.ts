import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { taskInputSchema } from '../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { loadScope } from '../scripts/contract-pipeline/loadScope';
import { runPipeline } from '../scripts/contract-pipeline/runPipeline';
import type {
	ModuleMap,
	PipelineAdapters,
	PipelineOptions,
	PipelineScope,
	Shape,
	WriterWork
} from '../scripts/contract-pipeline/pipeline.types';

const score = 'function.execution-runtimes-score-resource-host';
const rank = 'function.execution-runtimes-rank-resource-placement';
const clock = 'function.projects-sessions-next-tracker-clock';
const shape: Shape = {
	name: 'scoreResourceHost',
	parameters: [{ name: 'host', type: 'ResourceHost' }],
	returns: 'ResourceHostScore',
	events: []
};
const changed = { ...shape, returns: 'PlacementScore' };

let tmp: string;
let scope: PipelineScope;
let options: PipelineOptions;
let map: ModuleMap;

beforeEach(async () => {
	tmp = await mkdtemp(join(tmpdir(), 'harness-contract-pipeline-'));
	scope = await loadScope(process.cwd(), [rank, score, clock]);
	options = {
		item: 'test00',
		feature: { id: 'mock', goal: 'Review placement contracts', tldr: 'Placement' },
		parallel: 2,
		budget: 1,
		out: join(tmp, 'run'),
		signal: new AbortController().signal
	};
	map = {
		modules: scope.units.map(({ id, responsibility, manifest }) => ({
			id,
			responsibility,
			dependencies: Array.from(new Set(manifest.dependencies.map(({ unit }) => unit)), (owner) => ({
				owner,
				interface: owner === score ? shape.name : owner,
				need: 'Use the registered boundary.'
			}))
		}))
	};
});

afterEach(async () => {
	await rm(tmp, { recursive: true, force: true });
});

it('publishes the owner shape first, runs parallel writers and checks each draft before locking', async () => {
	const fixture = mockPipeline('repair');
	await runPipeline(scope, options, {
		...fixture.io,
		locked: ({ module }) => {
			fixture.sessions.push('locked:' + module);
		}
	});
	const firstLock = fixture.sessions.findIndex((label) => label.startsWith('locked:'));
	expect(firstLock).toBeGreaterThan(0);
	expect(firstLock).toBeLessThan(fixture.sessions.indexOf('end:write:' + clock));
	expect(fixture.peak()).toBe(2);
	expect(fixture.sessions.indexOf('end:shape:' + score)).toBeLessThan(
		fixture.sessions.indexOf('start:write:' + rank)
	);

	const writes = fixture.sessions.filter((label) => label.startsWith('start:write:'));
	const reviews = fixture.sessions.filter((label) => label.startsWith('start:self-review:'));
	expect(reviews.map((label) => label.replace('self-review', 'write')).sort()).toEqual(
		writes.sort()
	);
	expect(new Set(fixture.sharedPrefixes)).toEqual(
		new Set([join(options.out, 'contract-prefix.1.txt')])
	);
	expect(await readFile(fixture.sharedPrefixes[0], 'utf8')).toContain(shape.name);
	expect(fixture.peer).not.toHaveBeenCalled();
	const events = await readFile(join(options.out, 'events.ndjson'), 'utf8');
	expect(events).toContain('"event":"connection-requested","from":"' + rank + '","to":"' + score);
	expect(events).toContain('"event":"connection-published","from":"' + score + '","to":"' + rank);
	expect(events).toContain('uses must match this owner-published connection');
	expect(events.match(/"event":"checker-passed"/g)).toHaveLength(3);
	const output = join(options.out, 'tasks');
	const tasks = await Promise.all(
		(await readdir(output)).map(async (name) =>
			taskInputSchema.parse(JSON.parse(await readFile(join(output, name), 'utf8')))
		)
	);
	expect(tasks.map(({ module }) => module).sort()).toEqual([clock, rank, score].sort());
	expect(tasks.every(({ model }) => model === 'claude-haiku-5-5')).toBe(true);
	expect(tasks.find(({ module }) => module === rank)?.instructions).toContain(shape.returns);
});

it('arbitrates a request and permits only the owner to republish before locking the new shape', async () => {
	const fixture = mockPipeline('change');
	await runPipeline(scope, options, fixture.io);
	expect(fixture.sessions.filter((label) => label === 'start:arbitrate')).toHaveLength(1);
	expect(fixture.sessions.filter((label) => label === 'start:shape:' + score)).toHaveLength(2);
	expect(fixture.sessions.filter((label) => label === 'start:shape:' + rank)).toHaveLength(0);
	const published = JSON.parse(await readFile(join(options.out, 'connections.2.json'), 'utf8'));
	expect(published).toEqual({ [score]: [changed] });
	const messages = fixture.peer.mock.calls.map(([, message]) => message).join('\n');
	expect(messages).toContain('Change requested');
	expect(messages).toContain('planner → ' + score);
	expect(messages).toContain('Published ' + JSON.stringify(changed));
});

it('rejects a plan gap before any downstream paid call or peer message', async () => {
	map.modules.pop();
	const fixture = mockPipeline('pass');
	await expect(runPipeline(scope, options, fixture.io)).rejects.toThrow('Module map omits');
	expect(fixture.sessions).toEqual(['start:plan', 'end:plan']);
	expect(fixture.peer).not.toHaveBeenCalled();
});

it('gives the writer the unknown state error and keeps admission closed if the repair fails', async () => {
	const fixture = mockPipeline('missing-state');
	await expect(runPipeline(scope, options, fixture.io)).rejects.toThrow('references unknown state');
	expect(fixture.sessions.filter((label) => label === 'start:write:' + rank)).toHaveLength(2);
	expect(await readdir(options.out)).toEqual(
		expect.arrayContaining(['module-map.json', 'events.ndjson'])
	);
	expect(await readdir(options.out)).not.toContain('tasks');
});

it('batches disjoint fresh drafts and checks every module before locking', async () => {
	scope.fromScratch = true;
	options.parallel = 1;
	options.verificationFiles = { [rank]: ['test/contract-pipeline.test.ts'] };
	const fixture = mockPipeline('batch');
	await runPipeline(scope, options, fixture.io);
	expect(fixture.sessions.filter((label) => label.startsWith('start:write:'))).toHaveLength(1);
	expect(await readdir(join(options.out, 'tasks'))).toHaveLength(3);
	const input = JSON.parse(await readFile(join(options.out, 'tasks', 'mock.2.json'), 'utf8'));
	expect(input.module).toBe(rank);
	expect(input.verificationFiles).toEqual(options.verificationFiles[rank]);
});

function mockPipeline(mode: string) {
	let active = 0;
	let peak = 0;
	const draftsBySession = new Map<string, string>();
	const sessions: string[] = [];
	const sharedPrefixes: string[] = [];
	const peer = vi.fn<PipelineAdapters['peer']>().mockResolvedValue();
	const io: PipelineAdapters = {
		peer,
		report: () => undefined,
		async model({ stage, unit, prompt, sharedPromptFile, resume }) {
			if (sharedPromptFile) sharedPrefixes.push(sharedPromptFile);
			const label = unit ? stage + ':' + unit : stage;
			sessions.push('start:' + label);
			peak = Math.max(peak, ++active);
			try {
				if (stage === 'write') await setTimeout(unit === clock ? 60 : 10);
				const sessionId = stage === 'write' ? 'mock-' + sessions.length : resume;
				if (stage === 'write') draftsBySession.set(sessionId!, prompt);
				if (stage === 'self-review') expect(draftsBySession.has(sessionId!)).toBe(true);
				let supplied = stage === 'self-review' ? draftsBySession.get(sessionId!)! : prompt;
				if (stage === 'self-review' && mode === 'repair' && prompt.includes('uses must match'))
					supplied += '\nCorrect this exact checker error: ' + shape.returns;
				return {
					data: response(stage === 'self-review' ? 'write' : stage, mode, supplied),
					costUsd: 0,
					sessionId,
					model: 'claude-sonnet-5-5'
				};
			} finally {
				sessions.push('end:' + label);
				active--;
			}
		}
	};
	return { io, peer, sessions, sharedPrefixes, peak: () => peak };
}

function response(stage: string, mode: string, prompt: string) {
	if (stage === 'plan') return map;
	if (stage === 'arbitrate')
		return { decisions: [{ request: 0, approved: true, reason: 'MOCK approved need.' }] };
	if (stage === 'shape') return { shapes: [prompt.includes('"approved":[]') ? shape : changed] };
	const feedback = '\nCorrect this exact checker error: ';
	const [source, error] = prompt.split(feedback);
	if (mode === 'batch') {
		const { modules } = JSON.parse(source.split('Evidence (JSON):\n')[1]) as {
			modules: { work: WriterWork; existing?: unknown }[];
		};
		expect(modules.every(({ existing }) => existing === undefined)).toBe(true);
		return {
			drafts: modules
				.reverse()
				.map(({ work }) => ({ id: work.unit.id, draft: draft(work, 'pass') }))
		};
	}
	const clean = source.split('\nRepair the reviewer finding: ')[0];
	const { work } = JSON.parse(clean.split('Evidence (JSON):\n')[1]) as { work: WriterWork };
	if (error) expect(error).toContain(mode === 'repair' ? shape.returns : '"missing"');
	return draft(work, work.unit.id === rank ? mode : 'pass', error);
}

function draft(work: WriterWork, mode: string, error?: string) {
	const use = mode === 'repair' && !error ? [{ owner: score, shape: changed }] : work.uses;
	const rankWantsChange = mode === 'change' && work.canRequestChanges;
	const badState = mode === 'missing-state';
	return {
		contract: {
			responsibility: work.unit.responsibility,
			inputs: [],
			outputs: [{ name: 'result', type: 'number', description: 'Computed score.' }],
			errors: []
		},
		provides: work.provides,
		uses: use,
		states: [{ id: 'ready', description: 'A valid request was handled.' }],
		rules: ['Preserve source behavior.'],
		exampleTests: [
			{
				title: 'Result',
				state: badState ? 'missing' : 'ready',
				arrange: 'A valid request',
				assert: 'A result returned'
			}
		],
		requests: rankWantsChange
			? [{ owner: score, shape: changed, reason: 'Use the new result type.' }]
			: []
	};
}
