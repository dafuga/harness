import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { taskInputSchema } from '../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { z } from 'zod';
import { modelCaller } from '../scripts/contract-pipeline/modelCalls';
import { verifyOwnedCoverage } from '../scripts/h12bs4-pilot-coverage';
import { GitAdapter } from '../src/adapters/git-source-history/GitAdapter';
import { loadScope } from '../scripts/contract-pipeline/loadScope';
import { runPipeline } from '../scripts/contract-pipeline/runPipeline';
import {
	clock,
	changed,
	mockPipeline,
	rank,
	score,
	shape
} from './support/contractPipelineFixture';
import type {
	ModuleMap,
	PipelineOptions,
	PipelineScope
} from '../scripts/contract-pipeline/pipeline.types';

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
	const fixture = mockPipeline('repair', map);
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
	const fixture = mockPipeline('change', map);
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
	const fixture = mockPipeline('pass', map);
	await expect(runPipeline(scope, options, fixture.io)).rejects.toThrow('Module map omits');
	expect(fixture.sessions).toEqual(['start:plan', 'end:plan']);
	expect(fixture.peer).not.toHaveBeenCalled();
});

it('gives the writer the unknown state error and keeps admission closed if the repair fails', async () => {
	const fixture = mockPipeline('missing-state', map);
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
	const fixture = mockPipeline('batch', map);
	await runPipeline(scope, options, fixture.io);
	expect(fixture.sessions.filter((label) => label.startsWith('start:write:'))).toHaveLength(1);
	expect(await readdir(join(options.out, 'tasks'))).toHaveLength(3);
	const input = JSON.parse(await readFile(join(options.out, 'tasks', 'mock.2.json'), 'utf8'));
	expect(input.module).toBe(rank);
	expect(input.verificationFiles).toEqual(options.verificationFiles[rank]);
});

it('retries one timed-out writer and locks each recovered draft', async () => {
	const fixture = mockPipeline('stall', map);
	await runPipeline(scope, options, fixture.io);
	expect(fixture.sessions.filter((label) => label === 'start:write:' + score)).toHaveLength(2);
	const events = await readFile(join(options.out, 'events.ndjson'), 'utf8');
	expect(events).toContain('"event":"writer-retry","unit":"' + score);
	expect(await readdir(join(options.out, 'tasks'))).toHaveLength(3);
});

it('keeps a fresh contract with no behavior checklist out of the locked set', async () => {
	scope.fromScratch = true;
	const fixture = mockPipeline('quality-gap', map);
	await expect(runPipeline(scope, options, fixture.io)).rejects.toThrow('behavior checklist');
});

it('rejects an uncovered changed function and an unchanged source without execution proof', async () => {
	const git = new GitAdapter(tmp);
	await git.run(['init', '-q']);
	const path = 'owner.ts';
	const source = join(tmp, path);
	const report = join(tmp, 'lcov.info');
	const old = 'export function owner(value: number) {\n  return value < 5;\n}\n';
	await writeFile(source, old);
	await git.run(['add', path]);
	await git.run([
		'-c',
		'user.name=Fixture',
		'-c',
		'user.email=fixture@example.test',
		'commit',
		'-qm',
		'chore: pin fixture'
	]);
	await writeFile(report, 'SF:' + path + '\nDA:2,0\nend_of_record\n');
	expect(() => verifyOwnedCoverage(tmp, 'HEAD', [path], report)).toThrow('Unchanged checkpoint');
	await writeFile(source, old.replace('< 5', '<= 5'));
	expect(() => verifyOwnedCoverage(tmp, 'HEAD', [path], report)).toThrow(
		'missed changed executable line'
	);
	await writeFile(report, 'SF:' + path + '\nFN:1,owner\nFNDA:0,owner\nDA:2,1\nend_of_record\n');
	expect(() => verifyOwnedCoverage(tmp, 'HEAD', [path], report)).toThrow(
		'did not execute changed function'
	);
	await writeFile(report, 'SF:' + path + '\nFN:1,owner\nFNDA:1,owner\nDA:2,1\nend_of_record\n');
	expect(verifyOwnedCoverage(tmp, 'HEAD', [path], report)).toEqual([
		{ path, changed: true, functions: ['owner:1'], lines: [2] }
	]);
});

it('lets a healthy three-module write finish after thirty silent seconds and still kills a stall', async () => {
	vi.useFakeTimers();
	try {
		let stalled = false;
		const call = modelCaller(100, {
			options,
			record: () => undefined,
			prefix: () => undefined,
			cache: new Map(),
			io: {
				report: () => undefined,
				peer: async () => undefined,
				model: async ({ onOutput }) => {
					onOutput?.();
					return new Promise((resolve) => {
						if (!stalled)
							setTimeout(
								() => resolve({ model: 'claude-sonnet-5-5', data: 'healthy', costUsd: 0 }),
								83_250
							);
					});
				}
			}
		});
		const healthy = expect(
			call('write', z.string(), 'MOCK', undefined, { unitCount: 3 })
		).resolves.toBe('healthy');
		await vi.advanceTimersByTimeAsync(83_250);
		await healthy;
		stalled = true;
		const silent = expect(
			call('write', z.string(), 'MOCK', undefined, { unitCount: 3 })
		).rejects.toThrow('no stream output for 100 seconds');
		await vi.advanceTimersByTimeAsync(100_000);
		await silent;
	} finally {
		vi.useRealTimers();
	}
});
