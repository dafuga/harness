import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { runLandFactory } from '../src/commands/development-tooling/factory-command/LandFactory/landFactoryRun';
import type { FactoryOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { commits, outside } from './support/landFactoryLine';
import type { World } from './support/landFactoryLine.types';

let root = '';
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'land-factory-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Each read of the head answers with the next commit, and the last one stays. */
function host(options: { heads: string[]; error?: string }) {
	const heads = [...options.heads];
	const world: World = {
		rows: [{ id: 'u1', kind: 'code', error: options.error }]
	};
	const line = outside(world);
	const adapter: FactoryOutsideAdapter = async (family, action, request) => {
		const answer = await line.deps[family](action, request);
		if (family === 'git' && request.query === 'prepare')
			return { ...answer, sourceCommit: heads[0], headCommit: heads[0], worktree: root };
		if (family === 'unit-engine') return { ...answer, headCommit: request.headCommit };
		if (request.query !== 'head') return answer;
		if (heads.length > 1) heads.shift();
		return { headCommit: heads[0], state: 'OPEN' };
	};
	return { adapter, names: () => line.calls.map((call) => call.name) };
}
const request = () => ({ mode: 'direct' as const, pr: '731', item: 'demo', root });

test('the real runner lands a change and times every step', async () => {
	const { adapter, names } = host({ heads: [commits.source] });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'merged', mergeCommit: commits.merge, attempts: 1 });
	expect(Object.keys(result.steps)).toHaveLength(8);
	expect(names().filter((call) => call === 'pull-request:merge')).toHaveLength(1);
});

test('a moved head is checked again on the new commit before it lands', async () => {
	const { adapter, names } = host({ heads: [commits.source, commits.moved] });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'merged', attempts: 2 });
	expect(names().filter((call) => call === 'unit-engine:run')).toHaveLength(2);
	expect(names().filter((call) => call === 'pull-request:merge')).toHaveLength(1);
});

test('a worse unit stays unmerged', async () => {
	const { adapter, names } = host({ heads: [commits.source], error: 'expected 4' });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'blocked', mergeCommit: null, attempts: 1 });
	expect(names()).not.toContain('pull-request:merge');
});

test('a stopped run is refused and never called merged', async () => {
	const { adapter, names } = host({ heads: [commits.source] });
	const result = await runLandFactory({ ...request(), skipTests: true }, adapter);
	expect(result).toMatchObject({ status: 'refused', mergeCommit: null });
	expect(result.note).toContain('validate-request');
	expect(names()).toEqual([]);
});
