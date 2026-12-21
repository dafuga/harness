import { expect, test } from 'vitest';
import { dependencies, graph } from '../scripts/shared-checks/checkUnitGraph';
import { allPassed } from '../scripts/shared-checks/checkUnitHistory';
import { contextLimit } from '../scripts/shared-checks/checkUnitCapacity';
import { screenshots } from '../scripts/shared-checks/checkUnitJobs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a new registered component inherits the full viewport matrix without a new test', () => {
	const jobs = screenshots({
		id: 'component-Example',
		name: 'Example',
		kind: 'component',
		pages: [],
		paths: []
	});
	expect(new Set(jobs.map((j) => j.id)).size).toBe(8);
	expect(jobs.map((j) => j.viewport)).toContain('phone');
});
test('nested page selection includes module, factory, child, parent, and terminates on cycles', () => {
	const links = new Map([
		['page', ['parent']],
		['parent', ['child']],
		['child', ['factory', 'parent']],
		['factory', ['module']],
		['unrelated', []]
	]);
	expect(dependencies(links, ['page'])).toEqual(['child', 'factory', 'module', 'page', 'parent']);
});
test('resolve imports, aliases and re-exports from the same dependency graph', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-selection-'));
	try {
		const files = ['one', 'two', 'three'].map((key) => key + '.ts');
		writeFileSync(join(dir, files[0]), "export {x} from './two';");
		writeFileSync(join(dir, files[1]), "import {x} from './three';");
		writeFileSync(join(dir, files[2]), 'export const x=true;');
		expect(dependencies(graph(dir, files), [files[0]])).toEqual([...files].sort());
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('missing, duplicate or failed results cannot advance the branch', () => {
	const a = { id: 'a', elapsedMs: 1 },
		b = { id: 'b', elapsedMs: 2 };
	const jobs = [a, b].map((r) => ({ ...r, files: [] }));
	expect(allPassed(jobs, [a])).toBe(false);
	expect(allPassed(jobs, [a, a])).toBe(false);
	expect(allPassed(jobs, [a, { ...b, error: 'failed' }])).toBe(false);
	expect(allPassed(jobs, [b, a])).toBe(true);
});
test('RAM headroom and CPU govern extra contexts', () => {
	const gb = 1024 ** 3;
	expect(contextLimit(gb, 32 * gb, 8)).toBe(1);
	expect(contextLimit(12 * gb, 32 * gb, 8)).toBe(7);
});
