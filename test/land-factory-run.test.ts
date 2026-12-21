import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { runLandFactory } from '../src/commands/development-tooling/factory-command/landFactoryRun';

const sha = (digit: string) => digit.repeat(40);
let root = '';
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'land-factory-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function host(options: { heads: string[]; error?: string }) {
	const calls: string[] = [];
	const heads = [...options.heads];
	const pull = { number: 58, title: 'Tidy', state: 'OPEN', isDraft: false, isFork: false };
	const branches = { baseBranch: 'hub-finish-batch', headBranch: 'topic/tidy' };
	const adapter = async (family: string, action: string, request: Record<string, unknown>) => {
		calls.push(family + ':' + action);
		if (family === 'github' && request.query === 'change')
			return { pulls: [{ ...pull, ...branches, headCommit: heads[0], files: ['a.ts'] }] };
		if (family === 'github') {
			if (heads.length > 1) heads.shift();
			return { headCommit: heads[0], state: 'OPEN' };
		}
		if (family === 'git' && request.query === 'moved')
			return { baseCommit: sha('1'), files: [], parts: [] };
		if (family === 'git')
			return {
				baseCommit: sha('1'),
				sourceCommit: request.headCommit,
				headCommit: request.headCommit,
				rebased: false,
				worktree: root,
				files: ['a.ts']
			};
		if (family === 'dependency-graph')
			return request.query === 'select' ? { units: ['unit'], parts: [] } : { reach: {} };
		if (family === 'unit-engine') {
			const rows = [{ id: 'unit', kind: 'code', error: options.error }];
			return { headCommit: request.headCommit, rows, baseline: [], cached: 0, elapsedMs: 5 };
		}
		if (family === 'pull-request') return { status: 'merged', mergeCommit: sha('9') };
		return { ok: true };
	};
	return { adapter, calls };
}
const request = () => ({ mode: 'direct' as const, pr: '58', item: 'demo', root });

test('the real runner lands a change and times every step', async () => {
	const { adapter, calls } = host({ heads: [sha('2')] });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'merged', mergeCommit: sha('9'), attempts: 1 });
	expect(Object.keys(result.steps)).toHaveLength(8);
	expect(calls.filter((call) => call === 'pull-request:merge')).toHaveLength(1);
});

test('a moved head is checked again on the new commit before it lands', async () => {
	const { adapter, calls } = host({ heads: [sha('2'), sha('3')] });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'merged', attempts: 2 });
	expect(calls.filter((call) => call === 'unit-engine:run')).toHaveLength(2);
	expect(calls.filter((call) => call === 'pull-request:merge')).toHaveLength(1);
});

test('a worse unit stays unmerged', async () => {
	const { adapter, calls } = host({ heads: [sha('2')], error: 'expected 4' });
	const result = await runLandFactory(request(), adapter);
	expect(result).toMatchObject({ status: 'blocked', mergeCommit: null, attempts: 1 });
	expect(calls).not.toContain('pull-request:merge');
});

test('a stopped run is refused and never called merged', async () => {
	const { adapter, calls } = host({ heads: [sha('2')] });
	const result = await runLandFactory({ ...request(), skipTests: true }, adapter);
	expect(result).toMatchObject({ status: 'refused', mergeCommit: null });
	expect(result.note).toContain('validate-request');
	expect(calls).toEqual([]);
});
