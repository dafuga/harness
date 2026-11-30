import type { Written } from './shared-select-impact.test.types';
import * as sourceIndex from '../src/services/development-tooling/source-index-service/SourceIndexService';
import { readdirSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { HandlerRuntimeAdapter } from '../packages/reports/src/components/explorer-ui/harness-compare/HandlerRuntimeAdapter';
import { WorkingTreeAdapter } from '../src/adapters/git-source-history/WorkingTreeAdapter';
import type { ImpactReport, ImpactSide } from '../src/core/development-tooling/impactTypes';
import { ImpactService } from '../src/services/reports-media/impact-service/ImpactService';
import { SourceGraphService } from '../src/services/SourceGraphService';
import { impactKernel } from '../src/utils/impact-kernel/impactKernel';
import {
	hasExpectedSourceBinding,
	readBuildAliases,
	readSelectImports
} from './utils/shared-select-impact/imports';
import { loadUnits } from '../src/workflows/development-tooling/load-units/loadUnits';
const select = 'packages/reports/src/components/Select.svelte';
const canonicalSelect = 'packages/reports/src/components/shared-primitives/Select.svelte';
const selectTest = 'packages/reports/test/components/select.test.ts';
const indexer = new sourceIndex.SourceIndexService();
const analysis = new ImpactService(new HandlerRuntimeAdapter(impactKernel));
const reports = new Map<string, Promise<ImpactReport>>();
let loaded: Awaited<ReturnType<typeof loadUnits>>;
let builds: Record<string, Record<string, string>>;
let written: Written[];
beforeAll(async () => {
	loaded = await loadUnits(process.cwd(), undefined, indexer);
	builds = Object.fromEntries(
		readdirSync('packages').map((name) => [name, readBuildAliases(name)])
	);
	written = [...loaded.index.files.keys()].flatMap((from) =>
		readSelectImports(loaded.index, builds, from, [select, canonicalSelect])
	);
}, 60_000);
function side(index: sourceIndex.SourceIndex): ImpactSide {
	return {
		revision: 'working-tree',
		config: loaded.config,
		entries: [...index.files.values()].map(({ path, hash }) => ({ path, hash })),
		manifests: loaded.stored,
		scenarios: loaded.scenarios,
		graph: new SourceGraphService().build(index, loaded.stored, loaded.scenarios)
	};
}
function changed(path: string): Promise<ImpactReport> {
	const head = side(loaded.index);
	const entries = head.entries.map((entry) =>
		entry.path === path ? { ...entry, hash: '0'.repeat(40) } : entry
	);
	const report =
		reports.get(path) ?? analysis.compute({ ...head, revision: 'before', entries }, head);
	reports.set(path, report);
	return report;
}
const owner = (path: string | undefined) =>
	loaded.stored.find((unit) => unit.status === 'active' && unit.owns.source.includes(path ?? ''))
		?.id;
const consumers = (entry = select) =>
	written.filter(
		(item) =>
			item.to === entry &&
			!item.from.startsWith('packages/reports/src/') &&
			loaded.index.files.get(item.from)?.classification !== 'test' &&
			owner(item.from) !== owner(select)
	);
test('no import written through a build alias of any package is left as a package from outside', () => {
	const declared = Object.fromEntries(
		Object.entries(builds).filter(([, own]) => Object.keys(own).length)
	);
	const reportsAliases = { $reports: '../reports/src', $shared: '../reports/src/components' };
	expect(declared).toEqual({
		desktop: { ...reportsAliases, $desktop: './src' },
		hub: { ...reportsAliases, $desktop: '../desktop/src' },
		reports: { $reports: './src', $desktop: '../desktop/src', $shared: './src/components' }
	});
	const resolved = (item: Written) =>
		hasExpectedSourceBinding(loaded.config.references, item) &&
		loaded.index.files
			.get(item.from)
			?.references.some((found) => found.path === item.to && item.to);
	expect(
		written.filter((item) => !resolved(item)).map((item) => `${item.from} ${item.specifier}`)
	).toEqual([]);
	const names = new Set(Object.values(builds).flatMap((own) => Object.keys(own)));
	const outside = [...loaded.index.files.values()].filter((file) =>
		file.references.some((item) => names.has(item.external ?? ''))
	);
	expect(
		outside.map((file) => file.path),
		'workspace build aliases must resolve inside their owning package'
	).toEqual([]);
});
test('the registry stores Select as a derived dependency of each of its consumers, and is not stale', () => {
	expect(loaded.index.files.get(selectTest)?.classification).toBe('test');
	expect(
		written
			.filter((item) => item.to === select && !consumers().includes(item))
			.map((item) => item.from)
	).toEqual([selectTest]);
	const units = [...consumers(), ...consumers(canonicalSelect)].map((item) => owner(item.from));
	expect(units.sort()).toEqual([
		...[
			'agent-controls',
			'agent-settings',
			'catalog-view',
			'design-panel',
			'environment-picker',
			'game-checkpoint-editor',
			'game-create',
			'game-level-brief',
			'game-live-ai',
			'game-view-fields'
		].map((name) => `desktop.component.${name}`),
		...['remote-approval', 'runtime-screens'].map((name) => `desktop.component.${name}`),
		...['invitation-form', 'project-create'].map((name) => `hub.component.${name}`)
	]);
	const linked = (id: string | undefined) =>
		loaded.stored
			.find((unit) => unit.id === id)
			?.dependencies.some((item) => item.unit === owner(select) && item.origin === 'derived');
	expect(units.filter((id) => !linked(id))).toEqual([]);
	expect(loaded.fresh.updated).toEqual([]);
});
test('a change of Select reaches its consumers, the pages that show them, and their tests and scenarios', async () => {
	const report = await changed(select);
	const canonical = await changed(canonicalSelect);
	expect(canonical.units.direct).toEqual(report.units.direct);
	expect(canonical.units.indirect).toEqual(
		expect.arrayContaining(
			[...consumers(), ...consumers(canonicalSelect)].map((item) => owner(item.from))
		)
	);
	expect(canonical.tests.selected).toEqual(expect.arrayContaining(report.tests.selected));
	expect(canonical.scenarios.affected).toEqual(expect.arrayContaining(report.scenarios.affected));
	expect(report.units.direct).toEqual(['reports.component.select']);
	expect(report.units.indirect).toEqual(
		expect.arrayContaining(consumers().map((item) => owner(item.from)))
	);
	const shown = [
		'desktop.page.root',
		'desktop.page.settings',
		'hub.page.root',
		'hub.page.projects-project-id-harness-path',
		'hub.page.projects'
	];
	// Hub Home opens the shared composer from its Agents dialog.
	const between = [
		'desktop.component.runtime-evidence',
		'hub.component.members-panel',
		'reports.component.projects-sessions-hub-home-hub-home-composer'
	];
	expect(report.units.indirect).toEqual(
		expect.arrayContaining([...shown, 'hub.page.projects-project-id-members', ...between])
	);
	// shared-select-reports.spec.ts renders no Select; only false unresolved imports selected it.
	const own = ['test/components/select.test.ts'];
	const theirs = ['runtime-screens', 'runtime-evidence'].map(
		(name) => `desktop/test/components/${name}.test.ts`
	);
	expect(report.tests.selected).toEqual(
		expect.arrayContaining(
			[...own.map((path) => `reports/${path}`), ...theirs].map((path) => `packages/${path}`)
		)
	);
	const scenarios = [
		'agent-settings',
		'desktop-native',
		'desktop-renderer',
		'remote-mobile-ui',
		'runtime-evidence-ui'
	];
	expect(report.scenarios.affected).toEqual(
		expect.arrayContaining([...scenarios, 'explorer-shell', 'harness-console'])
	);
	expect([report.expanded, report.tests.excluded.length > 0]).toEqual([false, true]);
}, 60_000);
test('a change of Select reaches every unit, test and scenario that a change of a consumer reaches', async () => {
	for (const entry of [select, canonicalSelect]) {
		const target = await changed(entry);
		const reached = new Set([...target.units.direct, ...target.units.indirect]);
		const omitted: string[] = [];
		for (const item of consumers(entry)) {
			const importer = await changed(item.from);
			const units = importer.expanded
				? [owner(item.from) ?? 'no owner']
				: [...importer.units.direct, ...importer.units.indirect];
			const due = importer.expanded
				? []
				: [...importer.tests.selected, ...importer.scenarios.affected];
			const got = [...target.tests.selected, ...target.scenarios.affected];
			const lost = [
				...units.filter((unit) => !reached.has(unit)),
				...due.filter((name) => !got.includes(name))
			];
			if (lost.length > 0)
				omitted.push(`${item.from}: ${lost.length} not reached, first ${lost[0]}`);
		}
		expect(omitted).toEqual([]);
	}
}, 60_000);
test('declaring the Select imports moves those references alone: packages and uncertainties stay', async () => {
	const kept = loaded.config.references.filter(
		(entry) => entry.specifier !== '$shared/Select.svelte'
	);
	const bare = await indexer.index(new WorkingTreeAdapter(loaded.root), {
		...loaded.config,
		references: kept
	});
	const moved = [...loaded.index.files.values()].flatMap((file) =>
		file.references.flatMap((now, at) => {
			const was = bare.files.get(file.path)?.references[at];
			return JSON.stringify(now) === JSON.stringify(was)
				? []
				: [[file.path, was?.external, now.path]];
		})
	);
	expect(moved.filter(([, was, to]) => was !== '$shared' || to !== select)).toEqual([]);
	expect(moved.map(([from]) => from).sort()).toEqual(
		consumers()
			.filter((item) => item.specifier.startsWith('$shared/'))
			.map((item) => item.from)
			.sort()
	);
	expect(side(loaded.index).graph.uncertain).toEqual(side(bare).graph.uncertain);
}, 60_000);
