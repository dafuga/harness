// @harness-uid u_h2cj5iwl23
import { uniqueNames } from './checkDraft';
import type { ModuleMap, PlannedModule, PipelineScope } from './pipeline.types';
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';

export function retainExternalBoundaries(
	map: ModuleMap,
	scope: PipelineScope,
	includeSelected = false
): ModuleMap {
	const metadata = [...scope.externals];
	if (includeSelected)
		for (const { id, responsibility, manifest } of scope.units)
			metadata.push({ id, responsibility, symbols: manifest.owns.symbols });
	const registeredOwners = new Map(metadata.map((unit) => [unit.id, unit]));
	const registered = new Map(scope.units.map(({ id, manifest }) => [id, manifest.dependencies]));
	return {
		modules: map.modules.map((unit) => {
			const covered = new Set(unit.dependencies.map(({ owner }) => owner));
			const dependencies = expandBindingLists(unit.dependencies);
			for (const { unit: id } of registered.get(unit.id) ?? []) {
				const dependency = registeredOwners.get(id);
				if (!dependency || covered.has(id)) continue;
				covered.add(id);
				dependencies.push({
					owner: id,
					interface: registeredBinding(unit.id, dependency, scope),
					need: ('Use the registered dependency. ' + dependency.responsibility).slice(
						0,
						400
					)
				});
			}
			return { ...unit, dependencies };
		})
	};
}


function registeredBinding(consumer: string, owner: PipelineScope['externals'][number], scope: PipelineScope) {
	if (owner.symbols.length === 1) return owner.symbols[0].slice(0, 100);
	const source = [...(scope.sources.get(consumer)?.values() ?? [])].join('
');
	const identifiers = new Set(source.match(/[A-Za-z_$][\w$]*/g));
	return (owner.symbols.find((name) => identifiers.has(name)) ?? owner.id).slice(0, 100);
}

function expandBindingLists(dependencies: PlannedModule['dependencies']) {
	return dependencies.flatMap((dependency) => {
		const names = dependency.interface.split(',').map((name) => name.trim());
		if (names.length < 2 || !names.every((name) => /^[\w$.:-]+$/.test(name))) return [dependency];
		return names.map((name) => ({ ...dependency, interface: name }));
	});
}

export function validateMap(map: ModuleMap, scope: PipelineScope): PlannedModule[] {
	const byId = new Map(map.modules.map((unit) => [unit.id, unit]));
	const catalog = new Map(scope.units.map((unit) => [unit.id, unit]));
	if (map.modules.length !== byId.size) throw new Error('Module map repeats a unit.');
	uniqueNames(
		map.modules.map(({ responsibility }) => normalizeResponsibility(responsibility)),
		'module responsibility'
	);
	for (const unit of map.modules) {
		const entry = catalog.get(unit.id);
		if (!entry) throw new Error('Module map includes a unit outside the scope: ' + unit.id);
		checkDependencies(unit, entry);
	}
	for (const id of catalog.keys()) {
		if (!byId.has(id)) throw new Error('Module map omits ' + id);
	}
	return dependencyOrder(byId);
}

function checkDependencies(unit: PlannedModule, entry: ContractEntry): void {
	const expected = new Set(entry.manifest.dependencies.map(({ unit }) => unit));
	uniqueNames(
		unit.dependencies.map(({ owner, interface: name }) => owner + '/' + name),
		'connection in ' + unit.id
	);
	const missing = new Set(expected);
	for (const { owner } of unit.dependencies) {
		if (!expected.has(owner))
			throw new Error(`${unit.id} names an unexpected dependency: ${owner}`);
		missing.delete(owner);
	}
	if (missing.size) throw new Error(`${unit.id} omits dependencies: ${[...missing].join(', ')}`);
}

export function normalizeResponsibility(value: string) {
	return value
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

function dependencyOrder(byId: Map<string, PlannedModule>): PlannedModule[] {
	const visiting = new Set<string>();
	const done = new Set<string>();
	const ordered: PlannedModule[] = [];
	function visit(unit: PlannedModule) {
		if (done.has(unit.id)) return;
		if (visiting.has(unit.id))
			throw new Error('Module dependency cycle: ' + [...visiting, unit.id].join(' → '));
		visiting.add(unit.id);
		for (const { owner } of unit.dependencies) {
			const dependency = byId.get(owner);
			if (dependency) visit(dependency);
		}
		visiting.delete(unit.id);
		done.add(unit.id);
		ordered.push(unit);
	}
	for (const unit of byId.values()) visit(unit);
	return ordered;
}
