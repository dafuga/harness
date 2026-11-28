// @harness-uid u_sbz3zzk4fx
import { posix } from 'node:path';
import type { GraphEdge, UncertainNode } from '../../src/core/development-tooling/sourceTypes';
import { scenariosDirectory, unitsDirectory } from '../../src/core/development-tooling/unitsConfig';
import { impactSeeds } from '../../src/services/reports-media/impact-service/impactSeeds';
import { treeChanges } from '../../src/services/reports-media/impact-service/treeChanges';
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import type { RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';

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
	return {
		base: narrowUncertainty(initial[0]!, relevant),
		head: narrowUncertainty(initial[1]!, relevant)
	};
}

function workspaceSeedPaths(side: RevisionSide, path: string): string[] | undefined {
	const { classification } = classifyPath(path, side.config);
	if (classification === 'ignored') return [];
	if (classification === 'source' || classification === 'test') return [path];
	let units: string[] = [];
	if (path.startsWith(`${unitsDirectory}/`) && path.endsWith('.json')) {
		units = [path.slice(unitsDirectory.length + 1, -5)];
	}
	if (path.startsWith(`${scenariosDirectory}/`) && path.endsWith('.json')) {
		const scenario = side.scenarios.find(
			({ id }) => id === path.slice(scenariosDirectory.length + 1, -5)
		);
		units = scenario?.units ?? [];
	}
	const owned = side.manifests
		.filter(({ id }) => units.includes(id))
		.flatMap(({ owns }) => owns.source);
	return owned.length ? owned : undefined;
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

function relativeTarget(
	side: RevisionSide,
	entry: UncertainNode,
	directoryOnly = false
): string | undefined {
	const file = entry.node.slice(5);
	if (
		!entry.node.startsWith('file:') ||
		entry.reason !== 'unresolved-import' ||
		!/^\.\.?\/[\w./@-]*$/.test(entry.detail)
	)
		return undefined;
	const reference = side.index.files
		.get(file)
		?.references.find(
			({ uncertain }) => uncertain?.reason === entry.reason && uncertain.detail === entry.detail
		);
	if (!reference || reference.via === 'http') return undefined;
	if (directoryOnly && reference.via !== 'url') return undefined;
	const target = posix.normalize(posix.join(posix.dirname(file), entry.detail)).replace(/\/$/, '');
	return target === '..' || target.startsWith('../') ? undefined : target;
}

function trackedDescendants(side: RevisionSide, directory: string): string[] {
	const prefix = directory === '.' ? 'file:' : `file:${directory}/`;
	return side.graph.nodes.map(({ id }) => id).filter((id) => id.startsWith(prefix));
}
