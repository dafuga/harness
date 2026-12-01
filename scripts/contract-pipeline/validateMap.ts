// @harness-uid u_h2cj5iwl23
import { posix } from 'node:path';
import ts from 'typescript';
import { uniqueNames } from './checkDraft';
import type { ModuleMap, PlannedModule, PipelineScope } from './pipeline.types';
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';

export function retainExternalBoundaries(
	map: ModuleMap,
	scope: PipelineScope,
	includeSelected: boolean = false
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
					need: ('Use the registered dependency. ' + dependency.responsibility).slice(0, 400)
				});
			}
			return { ...unit, dependencies };
		})
	};
}

function registeredBinding(
	consumer: string,
	owner: PipelineScope['externals'][number],
	scope: PipelineScope
) {
	const direct = directRuntimeBinding(consumer, owner, scope);
	if (direct) return direct.slice(0, 100);
	if (owner.symbols.length === 1) return owner.symbols[0].slice(0, 100);
	const source = Object.values(scope.sources.get(consumer) ?? {}).join(' ');
	const identifiers = new Set(source.match(/[A-Za-z_$][\w$]*/g));
	return (owner.symbols.find((name) => identifiers.has(name)) ?? owner.id).slice(0, 100);
}

function directRuntimeBinding(
	consumer: string,
	owner: PipelineScope['externals'][number],
	scope: PipelineScope
) {
	const normalize = (path: string) => path.replace(/\.[cm]?[jt]sx?$/, '');
	const owned = new Set(Object.keys(scope.sources.get(owner.id) ?? {}).map(normalize));
	if (!owned.size) return;
	const names = new Set<string>();
	for (const [path, text] of Object.entries(scope.sources.get(consumer) ?? {})) {
		const contents = path.endsWith('.svelte')
			? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
					.map((match) => match[1])
					.join('\n')
			: text;
		const file = ts.createSourceFile(path + '.ts', contents, ts.ScriptTarget.Latest, false);
		for (const stmt of file.statements) {
			if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
			const relative = stmt.moduleSpecifier.text;
			if (!relative.startsWith('.')) continue;
			const target = normalize(posix.normalize(posix.join(posix.dirname(path), relative)));
			if (!owned.has(target) && !owned.has(posix.join(target, 'index'))) continue;
			const clause = stmt.importClause;
			if (
				!clause ||
				clause.isTypeOnly ||
				!clause.namedBindings ||
				!ts.isNamedImports(clause.namedBindings)
			)
				continue;
			for (const member of clause.namedBindings.elements) {
				if (!member.isTypeOnly) names.add((member.propertyName ?? member.name).text);
			}
		}
	}
	return owner.symbols.find((name) => names.has(name));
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
