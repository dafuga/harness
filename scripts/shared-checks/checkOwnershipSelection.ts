// @harness-uid u_sbz3zzk4fx
import type { ImpactReport } from '../../src/core/development-tooling/impactTypes';
import type { GraphEdge } from '../../src/core/development-tooling/sourceTypes';
import type { ScenarioManifest } from '../../src/core/development-tooling/unitTypes';
import { scenariosDirectory, unitsDirectory } from '../../src/core/development-tooling/unitsConfig';
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';
import { needsVisualScope, scopeVisualChecks } from './checkVisualSelection';

const SEAM_VIAS = new Set(['process', 'http', 'wasm', 'contract']);
const SHARED_INFRA_PREFIXES = ['scripts/shared-checks/', '.github/workflows/'] as const;
const SHARED_INFRA_FILES = new Set(['scripts/run-checks.ts']);
const ROUTE_LOCAL_RE = /(?:^|\/)src\/routes\//;
const SEAM_FILE_RE = /(?:Factory(?:\.types)?|ServerFactory|contract)\.[cm]?[jt]s$/i;
const CONTRACT_TEST_RE = /(?:contract|seam|roundtrip|dispatch|factory)\.test\.[cm]?[jt]s$/i;

export interface OwnedPrSelection {
	scenarios: ScenarioManifest[];
	selectedTests: Set<string>;
	owners: string[];
	directCallers: string[];
	seamTests: string[];
}

/** First changed path affecting shared build, package, lockfile, or check-runner infra. */
export function sharedInfraChange(impact: Pick<ImpactReport, 'changed'>): string | undefined {
	return impact.changed.find(
		({ path, classification }) =>
			classification !== 'ignored' &&
			(classification === 'global' ||
				SHARED_INFRA_FILES.has(path) ||
				SHARED_INFRA_PREFIXES.some((prefix) => path.startsWith(prefix)))
	)?.path;
}

/**
 * Select minimal PR checks: changed tests, owning parts' tests/scenarios,
 * direct callers (distance 1) and their direct tests/scenarios, plus contract tests at seams.
 * Returns undefined on ambiguous, unowned non-route source, global, or unclassified changes.
 */
export function selectOwnedPrCoverage(
	base: RevisionSide,
	head: RevisionSide,
	impact: ImpactReport
): OwnedPrSelection | undefined {
	if (impact.expanded || sharedInfraChange(impact)) return undefined;
	const seeds = collectOwnedSeeds(base, head, impact);
	if (!seeds) return undefined;
	const headTests = new Set(
		head.graph.nodes.filter((n) => n.kind === 'test').map((n) => n.id.slice(5))
	);
	const scenarioMap = new Map(head.scenarios.map((s) => [s.id, s]));
	const reverse = indexEdges([base.graph.edges, head.graph.edges], 'to');
	const forward = indexEdges([base.graph.edges, head.graph.edges], 'from');
	const changedTests = new Set(
		impact.changed.flatMap((c) =>
			c.classification === 'test' && c.status !== 'removed' ? [c.path] : []
		)
	);
	const tests = new Set<string>(changedTests);
	const scenarioIds = new Set<string>();
	const addNode = (id: string) => {
		if (id.startsWith('file:') && headTests.has(id.slice(5))) tests.add(id.slice(5));
		if (id.startsWith('scenario:') && scenarioMap.has(id.slice(9))) scenarioIds.add(id.slice(9));
	};
	const directCallers = collectDirectCallers(seeds.nodes, reverse, addNode);
	const seamTests = collectSeamTests(
		{ seeds: seeds.nodes, callers: directCallers, reverse, forward },
		headTests,
		addNode
	);
	for (const id of scenarioIds) {
		for (const { cwd, target } of scenarioMap.get(id)?.tests ?? []) {
			const file = [cwd === '.' ? undefined : cwd, target.split(/\s+/).at(-1)]
				.filter(Boolean)
				.join('/');
			if (headTests.has(file)) tests.add(file);
		}
	}
	if (seeds.hasSource && !tests.size && !scenarioIds.size) return undefined;
	const scenarios = pruneVisual(head, impact, { scenarioIds, tests, changedTests });
	return {
		scenarios,
		selectedTests: tests,
		owners: [...seeds.owners].sort(),
		directCallers: [...directCallers].sort(),
		seamTests: [...seamTests].sort()
	};
}

function pruneVisual(
	head: RevisionSide,
	impact: ImpactReport,
	state: { scenarioIds: Set<string>; tests: Set<string>; changedTests: Set<string> }
): ScenarioManifest[] {
	const scenarios = head.scenarios.filter((s) => state.scenarioIds.has(s.id));
	if (!needsVisualScope(impact, scenarios)) return scenarios;
	const known = {
		scenarios: { affected: [...state.scenarioIds], unaffected: [] },
		tests: { selected: [...state.tests], excluded: [], removed: [] }
	};
	return scopeVisualChecks(scenarios, state.tests, known, state.changedTests);
}

function collectOwnedSeeds(base: RevisionSide, head: RevisionSide, impact: ImpactReport) {
	const nodes = new Set<string>();
	const owners = new Set<string>();
	let hasSource = false;
	for (const { path, status, classification } of impact.changed) {
		if (classification === 'ignored') continue;
		if (classification === 'test') {
			nodes.add(`file:${path}`);
			continue;
		}
		if (classification === 'source') {
			hasSource = true;
			const sideOwners = activeOwners(status === 'removed' ? base : head, path);
			const baseOwners = activeOwners(base, path);
			const routeLocal = ROUTE_LOCAL_RE.test(path) && sideOwners.length === 0;
			if (
				(!routeLocal && sideOwners.length !== 1) ||
				(status === 'modified' && baseOwners.length > 1)
			)
				return undefined;
			nodes.add(`file:${path}`);
			for (const id of [...sideOwners, ...baseOwners]) (owners.add(id), nodes.add(`unit:${id}`));
			continue;
		}
		if (classification !== 'registry') return undefined;
		const units = [...registryUnits(base, path), ...registryUnits(head, path)];
		if (!units.length) return undefined;
		for (const id of units) {
			owners.add(id);
			nodes.add(`unit:${id}`);
			for (const side of [base, head])
				for (const owned of side.manifests.find((u) => u.id === id)?.owns.source ?? [])
					if (classifyPath(owned, side.config).classification !== 'ignored')
						nodes.add(`file:${owned}`);
		}
	}
	return nodes.size ? { nodes, owners, hasSource } : undefined;
}

function activeOwners(side: RevisionSide, path: string): string[] {
	return side.manifests
		.filter((u) => u.status === 'active' && u.owns.source.includes(path))
		.map((u) => u.id);
}

function registryUnits(side: RevisionSide, path: string): string[] {
	if (path.startsWith(`${unitsDirectory}/`) && path.endsWith('.json'))
		return [path.slice(unitsDirectory.length + 1, -5)];
	if (path.startsWith(`${scenariosDirectory}/`) && path.endsWith('.json')) {
		const id = path.slice(scenariosDirectory.length + 1, -5);
		return side.scenarios.find((s) => s.id === id)?.units ?? [];
	}
	return [];
}

function collectDirectCallers(
	seeds: ReadonlySet<string>,
	reverse: Map<string, GraphEdge[]>,
	addNode: (id: string) => void
): Set<string> {
	const directCallers = new Set<string>();
	for (const seed of seeds) {
		for (const edge of reverse.get(seed) ?? []) {
			addNode(edge.from);
			if (edge.via !== 'owns') directCallers.add(edge.from);
		}
	}
	for (const caller of directCallers)
		if (!caller.startsWith('scenario:'))
			for (const edge of reverse.get(caller) ?? []) addNode(edge.from);
	return directCallers;
}

function collectSeamTests(
	graph: {
		seeds: ReadonlySet<string>;
		callers: ReadonlySet<string>;
		reverse: Map<string, GraphEdge[]>;
		forward: Map<string, GraphEdge[]>;
	},
	headTests: ReadonlySet<string>,
	addNode: (id: string) => void
): Set<string> {
	const seamNodes = new Set<string>();
	for (const node of new Set([...graph.seeds, ...graph.callers])) {
		for (const edge of graph.reverse.get(node) ?? [])
			if (SEAM_VIAS.has(edge.via)) seamNodes.add(edge.from);
		for (const edge of graph.forward.get(node) ?? [])
			if (SEAM_VIAS.has(edge.via)) seamNodes.add(edge.to);
		if (node.startsWith('file:') && SEAM_FILE_RE.test(node.slice(5))) seamNodes.add(node);
	}
	const seamTests = new Set<string>();
	for (const seam of seamNodes) {
		for (const edge of graph.reverse.get(seam) ?? []) {
			if (edge.from.startsWith('scenario:')) {
				addNode(edge.from);
				continue;
			}
			const test = edge.from.slice(5);
			if (!edge.from.startsWith('file:') || !headTests.has(test)) continue;
			if (CONTRACT_TEST_RE.test(test) || SEAM_VIAS.has(edge.via)) {
				seamTests.add(test);
				addNode(edge.from);
			}
		}
	}
	return seamTests;
}

function indexEdges(lists: GraphEdge[][], key: 'from' | 'to'): Map<string, GraphEdge[]> {
	const map = new Map<string, GraphEdge[]>();
	for (const list of lists) {
		for (const edge of list) {
			const bucket = map.get(edge[key]);
			if (bucket) bucket.push(edge);
			else map.set(edge[key], [edge]);
		}
	}
	return map;
}
