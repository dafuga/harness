import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { impactSeeds } from '../src/services/reports-media/impact-service/impactSeeds';
import type { ImpactSide } from '../src/core/development-tooling/impactTypes';

const swiftReaders = [
	'packages/desktop/test/examples/desktop.adapter.ios-account.test.ts',
	'packages/desktop/test/ios-revision-stamp.test.ts',
	'packages/desktop/test/release-hub-origin.test.ts'
];
const swift = 'packages/desktop/ios/App/App/Remote/RemoteCache.swift';
const edge = (from: string, to: string, via: string) => ({ from, to, via, kind: 'x' });

function side(edges: ReturnType<typeof edge>[]): ImpactSide {
	return {
		revision: 'x',
		config: {
			schemaVersion: 1,
			workspaces: [{ name: '', root: '.' }],
			tests: ['test/'],
			global: ['package.json'],
			ignored: [],
			references: []
		},
		entries: [{ path: swift, mode: '100644', id: 'a' }],
		manifests: [],
		scenarios: [],
		graph: { nodes: [], edges, uncertain: [] }
	} as unknown as ImpactSide;
}

const seeded = (edges: ReturnType<typeof edge>[]) =>
	impactSeeds(
		[{ path: swift, status: 'modified' }],
		{ base: side(edges), head: side(edges) },
		() => true
	).seeds;

test('a unit that lists the Swift file as its own does not widen the selection', () => {
	expect(seeded([edge('unit:ios-remote', `file:${swift}`, 'owns')])).toEqual([]);
	expect(seeded([edge(`file:${swift}`, 'unit:other', 'contract')])).toEqual([]);
});

test('a file that something reads still selects what reads it', () => {
	expect(seeded([edge('file:test/reader.test.ts', `file:${swift}`, 'url')])).toEqual([
		`file:${swift}`
	]);
});

test('the desktop tests run beside the Swift checks read Swift or the project', () => {
	for (const path of swiftReaders) {
		const cases = path.replace('.test.ts', '.cases.ts');
		const text = [path, cases]
			.filter((file) => existsSync(file))
			.map((file) => readFileSync(file, 'utf8'))
			.join('\n');
		expect(text).toMatch(/ios\/App\/(App\/(Account|Remote)|App\.xcodeproj)|ios-revision|xcodeproj/);
	}
});
