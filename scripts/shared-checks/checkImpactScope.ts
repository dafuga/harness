// @harness-uid u_sbz3zzk4fx
import { posix } from 'node:path';
import type {
	GraphEdge,
	ResolvedReference,
	UncertainNode
} from '../../src/core/development-tooling/sourceTypes';
import { scenariosDirectory, unitsDirectory } from '../../src/core/development-tooling/unitsConfig';
import { impactSeeds } from '../../src/services/reports-media/impact-service/impactSeeds';
import { treeChanges } from '../../src/services/reports-media/impact-service/treeChanges';
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';

type OwnedContext = { paths: string[]; nodes: Set<string> };

export function scopeCheckImpact(base: RevisionSide, head: RevisionSide) {
	const initial = [base, head].map(addTrackedDirectoryEdges);
	const changes = treeChanges(base.entries, head.entries);
	const roots = new Set<string>();
	for (const { path, status } of changes) {
		const side = status === 'removed' ? base : head;
		const paths = workspaceSeedPaths(side, path);
		if (!paths) return { base: initial[0]!, head: initial[1]! };
		for (const file of paths) roots.add(classifyPath(file, side.config).workspaceRoot);
	}
	const { seeds } = impactSeeds(changes, { base, head });
	const relevant = workspaceDependents(initial, new Set(seeds), roots);
	const [b, h] = initial as [RevisionSide, RevisionSide];
	return { base: narrowUncertainty(b, relevant), head: narrowUncertainty(h, relevant) };
}

/** Narrow unrelated uncertain seeds when every non-ignored change has unambiguous ownership. */
export function narrowOwnedUncertainty(base: RevisionSide, head: RevisionSide) {
	const paths = new Set<string>();
	const nodes = new Set<string>();
	for (const { path, status } of treeChanges(base.entries, head.entries)) {
		const side = status === 'removed' ? base : head;
		const { classification } = classifyPath(path, side.config);
		if (classification === 'ignored') continue;
		const owned = ownedPathsForChange({ base, head, side }, { path, status, classification });
		if (!owned) return { base, head };
		owned.forEach((file) => (paths.add(file), nodes.add(`file:${file}`)));
	}
	if (!paths.size) return { base, head };
	const ctx: OwnedContext = { paths: [...paths], nodes };
	const prune = (side: RevisionSide) => ({
		...side,
		graph: {
			...side.graph,
			uncertain: side.graph.uncertain.filter((e) => keepOwnedEntry(side, e, ctx))
		}
	});
	return { base: prune(base), head: prune(head) };
}

function ownedPathsForChange(
	sides: { base: RevisionSide; head: RevisionSide; side: RevisionSide },
	change: { path: string; status: string; classification: string }
): string[] | undefined {
	const { path, status, classification } = change;
	if (classification === 'test') return [path];
	if (classification === 'source') {
		const owners = (s: RevisionSide) =>
			s.manifests.filter((u) => u.status === 'active' && u.owns.source.includes(path)).length;
		return owners(sides.side) === 1 && (status !== 'modified' || owners(sides.base) <= 1)
			? [path]
			: undefined;
	}
	if (classification !== 'registry') return undefined;
	const owned = [sides.base, sides.head].flatMap((side) => registryOwnedPaths(side, path));
	return owned.length ? owned : undefined;
}

function workspaceSeedPaths(side: RevisionSide, path: string): string[] | undefined {
	const { classification } = classifyPath(path, side.config);
	if (classification === 'ignored') return [];
	if (classification === 'source' || classification === 'test') return [path];
	const owned = registryOwnedPaths(side, path);
	return owned.length ? owned : undefined;
}

function registryOwnedPaths(side: RevisionSide, path: string): string[] {
	let units: string[] = [];
	if (path.startsWith(`${unitsDirectory}/`) && path.endsWith('.json'))
		units = [path.slice(unitsDirectory.length + 1, -5)];
	if (path.startsWith(`${scenariosDirectory}/`) && path.endsWith('.json')) {
		const id = path.slice(scenariosDirectory.length + 1, -5);
		units = side.scenarios.find((scenario) => scenario.id === id)?.units ?? [];
	}
	return side.manifests.filter(({ id }) => units.includes(id)).flatMap(({ owns }) => owns.source);
}

function workspaceDependents(
	sides: RevisionSide[],
	dependencies: Set<string>,
	roots: Set<string>
): Set<string> {
	for (const side of sides) {
		const owners = nodeWorkspaces(side);
		const reverse = reverseEdges(side.graph.edges);
		const reached = new Set(dependencies);
		for (const node of reached) {
			const workspace = owners.get(node);
			if (workspace) roots.add(workspace);
			for (const dependent of reverse.get(node) ?? []) reached.add(dependent);
		}
	}
	return roots;
}

function reverseEdges(edges: GraphEdge[]): Map<string, Set<string>> {
	const reverse = new Map<string, Set<string>>();
	for (const { from, to } of edges) {
		const dependents = reverse.get(to) ?? new Set<string>();
		dependents.add(from);
		reverse.set(to, dependents);
	}
	return reverse;
}

function nodeWorkspaces(side: RevisionSide): Map<string, string> {
	const workspace = (path: string) => classifyPath(path, side.config).workspaceRoot;
	const owners = new Map<string, string>();
	for (const { id } of side.graph.nodes) {
		if (id.startsWith('file:')) owners.set(id, workspace(id.slice(5)));
	}
	for (const unit of side.manifests) {
		const roots = new Set(unit.owns.source.map(workspace));
		if (roots.size === 1) owners.set(`unit:${unit.id}`, roots.values().next().value!);
	}
	return owners;
}

function narrowUncertainty(side: RevisionSide, relevant: ReadonlySet<string>): RevisionSide {
	const uncertain = side.graph.uncertain.filter((entry) => {
		const target = relativeTarget(side, entry);
		return target === undefined || relevant.has(classifyPath(target, side.config).workspaceRoot);
	});
	return { ...side, graph: { ...side.graph, uncertain } };
}

function addTrackedDirectoryEdges(side: RevisionSide): RevisionSide {
	const directories = new Map<string, string[]>();
	const edges: GraphEdge[] = [];
	const uncertain = side.graph.uncertain.filter((entry) => {
		const target = relativeTarget(side, entry, true);
		if (target === undefined) return true;
		const descendants = directories.get(target) ?? trackedDescendants(side, target);
		directories.set(target, descendants);
		if (!descendants.length) return true;
		edges.push(...descendants.map((to) => ({ from: entry.node, to, via: 'url' })));
		return false;
	});
	return { ...side, graph: { ...side.graph, uncertain, edges: [...side.graph.edges, ...edges] } };
}

function keepOwnedEntry(side: RevisionSide, entry: UncertainNode, context: OwnedContext): boolean {
	if (!entry.node.startsWith('file:')) return true;
	const reference = findUncertainReference(side, entry);
	if (!reference || reference.via === 'import') return true;
	if (reference.via === 'http') return false;
	if (context.nodes.has(entry.node)) return true;
	if (reference.via === 'url') {
		const target = relativeTarget(side, entry);
		return target === undefined || context.paths.some((path) => matchesTarget(path, target));
	}
	if (reference.via === 'dynamic-import')
		return dynamicMayReach(entry.node.slice(5), entry.detail, context.paths);
	return true;
}

function findUncertainReference(
	side: RevisionSide,
	entry: UncertainNode
): ResolvedReference | undefined {
	return side.index.files
		.get(entry.node.slice(5))
		?.references.find(
			({ uncertain }) => uncertain?.reason === entry.reason && uncertain.detail === entry.detail
		);
}

function dynamicMayReach(file: string, detail: string, paths: readonly string[]): boolean {
	const body = detail.replace(/^import\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?/, '');
	const match = /^['"`](\.\.?\/[^'"`$]*)/.exec(body);
	if (match?.[1]) {
		const raw = match[1];
		const spec =
			!raw.endsWith('/') && body.slice(match[0].length).startsWith('${') ? posix.dirname(raw) : raw;
		const target = normalizeWithinRepo(file, spec);
		if (target && paths.some((path) => matchesTarget(path, target))) return true;
	}
	return [...body.matchAll(/['"`]([^'"`${}\s]+\/[^'"`${}\s]+)['"`]/g)].some((m) =>
		paths.some((path) => matchesSegment(path, m[1]!.replace(/^\.?\//, '').replace(/\/$/, '')))
	);
}
function normalizeWithinRepo(file: string, spec: string): string | undefined {
	const target = posix.normalize(posix.join(posix.dirname(file), spec)).replace(/\/$/, '');
	return target === '..' || target.startsWith('../') ? undefined : target;
}
function matchesTarget(path: string, target: string): boolean {
	return (
		path === target ||
		path.startsWith(`${target}/`) ||
		path.startsWith(`${target}.`) ||
		target.startsWith(`${path}/`)
	);
}
function matchesSegment(path: string, seg: string): boolean {
	return seg.length > 0 && (path === seg || path.endsWith(`/${seg}`) || path.includes(`/${seg}/`));
}
function relativeTarget(
	side: RevisionSide,
	entry: UncertainNode,
	directoryOnly = false
): string | undefined {
	if (
		!entry.node.startsWith('file:') ||
		entry.reason !== 'unresolved-import' ||
		!/^\.\.?\/[\w./@-]*$/.test(entry.detail)
	)
		return undefined;
	const reference = findUncertainReference(side, entry);
	if (!reference || reference.via === 'http') return undefined;
	if (directoryOnly && reference.via !== 'url') return undefined;
	return normalizeWithinRepo(entry.node.slice(5), entry.detail);
}
function trackedDescendants(side: RevisionSide, directory: string): string[] {
	const prefix = directory === '.' ? 'file:' : `file:${directory}/`;
	return side.graph.nodes.map(({ id }) => id).filter((id) => id.startsWith(prefix));
}
