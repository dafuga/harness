import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { recordPageBuild } from '../src/commands/development-tooling/factory-command/UIRefineFactory/recordPageBuild';
import type { PageBuildRun } from '../src/commands/development-tooling/factory-command/UIRefineFactory/recordPageBuild.types';

const root = mkdtempSync(join(tmpdir(), 'page-record-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const git = (...args: string[]) =>
	execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root })
		.toString()
		.trim();
const commit = (text: string) => {
	writeFileSync(join(root, 'Card.svelte'), text);
	git('add', 'Card.svelte');
	git('commit', '-qm', 'c');
	return git('rev-parse', 'HEAD');
};

it('records a page, and names each number that is worse than the best landed page', () => {
	git('init', '-q');
	const startCommit = commit('a\n');
	const bestCommit = commit('a\nb\n');
	const run: PageBuildRun = {
		...{ page: 'PlansPage', item: 'x1', path: 'refine', status: 'landed', reason: 'done' },
		...{ startedAt: '2026-12-22T00:00:00Z', startCommit, bestCommit },
		plan: [{ kind: 'component', name: 'Card', action: 'refine', file: 'Card.svelte' }],
		...{ changedParts: ['Card'], commandCommits: [bestCommit], rounds: 1, modelCalls: null },
		...{ costUsd: 0, elapsedMs: 60_000, stages: null, cases: [], faults: [] }
	};
	const first = recordPageBuild(run, root);
	expect(first.worse).toEqual([]);
	expect(first.record.measures.handEditsPerPart).toEqual({ value: 0 });
	expect(first.record.measures.modelSecondsPerPart).toMatchObject({ value: null });
	commit('a\nb\nby hand\n');
	const second = recordPageBuild({ ...run, page: 'SettingsPage', faults: ['stuck'] }, root);
	expect(second.worse.map((one) => one.measure)).toEqual(['handEditsPerPart', 'faultsPerPart']);
	expect(second.worse[1]!.cause).toBe('1 against 0 on PlansPage; stuck');
});
