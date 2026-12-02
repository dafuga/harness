// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { ContractEntry } from '../contracts-command/contracts.types';

type DataBinding = { name: string; description: string; usedBy?: string[] };

export function buildDataModules(
	entries: ContractEntry[],
	roots: { id: string; title: string }[],
	bindings: Record<string, DataBinding>,
	changes: string[]
) {
	const catalog = new Map(entries.map((entry) => [entry.id, entry]));
	const names = new Map(roots.map(({ id, title }) => [id, title]));
	const kinds = new Set([
		'function',
		'module',
		'helper',
		'model',
		'type',
		'store',
		'service',
		'endpoint',
		'reducer'
	]);
	const consumers = dataConsumers(catalog, names, bindings, kinds);
	return [...new Set([...consumers.keys(), ...Object.keys(bindings)])].map((id) => {
		const unit = catalog.get(id);
		if (!validUnit(unit, kinds, changes.includes(id)))
			throw new ExpectedCliError('Unknown data module: ' + id);
		const binding = bindings[id];
		const callers = [...new Set([...(consumers.get(id) ?? []), ...(binding?.usedBy ?? [])])];
		if (!callers.length) throw new ExpectedCliError('Missing data consumer for ' + id);
		return {
			id,
			name: binding?.name ?? unit!.title,
			description: binding?.description ?? unit!.responsibility,
			usedBy: callers,
			status: rowStatus(unit, changes.includes(id))
		};
	});
}

function validUnit(unit: ContractEntry | undefined, kinds: Set<string>, change: boolean) {
	return unit ? kinds.has(unit.kind) : change;
}
function rowStatus(unit: ContractEntry | undefined, change: boolean) {
	if (!unit) return 'build';
	return change ? 'adapt' : 'reuse';
}
function dataConsumers(
	catalog: Map<string, ContractEntry>,
	names: Map<string, string>,
	bindings: Record<string, DataBinding>,
	kinds: Set<string>
) {
	const consumers = new Map<string, Set<string>>();
	const visited = new Set<string>();
	const queue = [...names.keys()];
	for (const id of queue) {
		if (visited.has(id)) continue;
		visited.add(id);
		for (const edge of catalog.get(id)?.manifest.dependencies ?? []) {
			const child = catalog.get(edge.unit);
			if (!child || !kinds.has(child.kind)) continue;
			const used = consumers.get(child.id) ?? new Set();
			used.add(names.get(id)!);
			names.set(child.id, dataName(child, bindings));
			consumers.set(child.id, used);
			queue.push(child.id);
		}
	}
	return consumers;
}

function dataName(entry: ContractEntry, bindings: Record<string, DataBinding>) {
	return bindings[entry.id]?.name ?? entry.title;
}
