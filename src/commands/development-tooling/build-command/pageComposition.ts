// @harness-uid u_kw7hf3onif
import { basename, dirname, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { toKebabCase } from '../../../helpers/strings/case';
import type { ContractEntry } from '../contracts-command/contracts.types';
import type { buildPlanDetails } from './buildPlanDetails';

type Bindings = NonNullable<Awaited<ReturnType<typeof buildPlanDetails>>>['parts'];

function sharedSource(path: string) {
	return /\/components\/(?:shared(?:-primitives)?\/|[^/]+\/explorer-kit\/)/.test(path);
}

/** Page sections stay with their screen. Repeated presentation patterns belong to the shared component library. */
export function pageComposition(target: string, entries: ContractEntry[], bindings: Bindings) {
	const byId = new Map(entries.map((entry) => [entry.id, entry]));
	const uses = new Map<string, Set<string>>();
	const scope = new Set<string>();
	const visited = new Set<string>();
	const incomingImage = new Map<string, string>();
	const queue = [target];
	for (const id of queue) {
		if (visited.has(id)) continue;
		visited.add(id);
		for (const next of componentUses(id, byId, bindings)) {
			scope.add(next);
			const callers = uses.get(next) ?? new Set<string>();
			callers.add(id);
			uses.set(next, callers);
			const image = bindings[id]?.image ?? incomingImage.get(id);
			if (image && !incomingImage.has(next)) incomingImage.set(next, image);
			queue.push(next);
		}
	}
	return { scope, uses, incomingImage, placement: placements(target, byId, bindings) };
}

function componentUses(id: string, byId: Map<string, ContractEntry>, bindings: Bindings) {
	const explicit = bindings[id]?.uses ?? [];
	for (const dependency of explicit) {
		if (!byId.has(dependency) && !bindings[dependency]?.change)
			throw new ExpectedCliError('Unknown component in the proposed composition: ' + dependency);
	}
	const catalog = byId.get(id)?.manifest.dependencies ?? [];
	return new Set([
		...explicit,
		...catalog.map((edge) => edge.unit).filter((child) => byId.get(child)?.kind === 'component')
	]);
}

function placements(target: string, byId: Map<string, ContractEntry>, bindings: Bindings) {
	const targetPath = byId.get(target)?.path;
	const components = targetPath?.match(/^(.*\/components)\//)?.[1];
	const pageFolder =
		targetPath && join(dirname(targetPath), toKebabCase(basename(targetPath, '.svelte')));
	return (id: string) => {
		const pattern = bindings[id]?.pattern;
		if (pattern === 'section') return { ownership: 'page-specific', plannedParent: pageFolder };
		if (pattern)
			return {
				ownership: 'shared',
				plannedParent: components && join(components, 'shared-primitives')
			};
		const path = byId.get(id)?.path;
		if (path && sharedSource(path)) return { ownership: 'shared', plannedParent: dirname(path) };
		return undefined;
	};
}
