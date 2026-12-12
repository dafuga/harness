import ts from 'typescript';
import { instanceProps, uiInstance, uiTypeMembers } from './factoryUiProps';
import { propAliases } from './factoryUiPropAliases';
import { typeBindings } from './factoryUiTypePaths';
import { uiTypeFacts } from './factoryUiTypeFacts';

function invalid(): never {
	throw new Error('Unverified component contract');
}

function expanded(file: ts.SourceFile | undefined, standalone: boolean) {
	const aliases = file ? propAliases(file) : undefined;
	const props = instanceProps(file, standalone, aliases);
	if (new Set(props.map((p) => p.name)).size !== props.length) invalid();
	return { props, aliases };
}

// Verify references within an already approved declaration blob without
// opening transitive imports. Only exported shapes accepted by uiTypeFacts qualify.
function checkDeclaration(source: ts.SourceFile | undefined, key: string) {
	if (!source) invalid();
	const aliases = propAliases(source);
	const node = aliases.resolve(key);
	if (!node) invalid();
	if (ts.isUnionTypeNode(node)) return;
	if (!ts.isTypeLiteralNode(node)) invalid();
	uiTypeMembers(node.members, 0, aliases);
	if (aliases.used.size) invalid();
}

function verifyBinding(
	entry: { name: string; from: string; imported?: string },
	modulePath: string | undefined,
	facts: ReturnType<typeof uiTypeFacts>,
	load: (path: string) => ts.SourceFile | undefined
) {
	if (entry.from === 'svelte') return;
	if (!modulePath || !facts.typeShapes?.some((s) => s.name === entry.name)) invalid();
	checkDeclaration(load(modulePath), entry.imported ?? entry.name);
}

function pinnedImports(
	path: string,
	file: ts.SourceFile | undefined,
	original: ReturnType<typeof expanded>,
	load: (path: string) => ts.SourceFile | undefined
) {
	const imports = new Map<string, { name: string; from: string; imported?: string }>();
	if (!file || !original.aliases?.used.size) return imports;
	const bindings = typeBindings(path, file, original.aliases.used);
	const facts = uiTypeFacts(path, file, original.props, load);
	for (const entry of facts.typeImports ?? []) {
		verifyBinding(entry, bindings.get(entry.name)?.path, facts, load);
		imports.set(entry.name, entry);
	}
	for (const key of original.aliases.used) if (!imports.has(key)) invalid();
	return imports;
}

function candidateProps(path: string, source: string, expected: ReturnType<typeof pinnedImports>) {
	const file = uiInstance(source);
	const { props, aliases } = expanded(file, true);
	if (!file || !aliases) return props;
	const imports = typeBindings(path, file, aliases.used);
	for (const key of expected.keys()) if (aliases.locals.has(key)) invalid();
	for (const key of aliases.used) {
		const pinned = expected.get(key);
		const found = imports.get(key);
		if (!pinned || found?.from !== pinned.from || found.imported !== pinned.imported) invalid();
	}
	return props;
}

function mismatch(
	path: string,
	prior: ReturnType<typeof instanceProps>,
	candidate: ReturnType<typeof instanceProps>
) {
	const stage = 'api' as const;
	const next = new Map(candidate.map((prop) => [prop.name, prop]));
	for (const { name: prop, type, optional } of prior) {
		const found = next.get(prop);
		if (!found) return { stage, path, prop, reason: 'missing prop' } as const;
		if (type !== found.type) return { stage, path, prop, reason: 'prop type mismatch' } as const;
		if (optional !== found.optional)
			return { stage, path, prop, reason: 'prop optionality mismatch' } as const;
		next.delete(prop);
	}
	if (!next.size) return undefined;
	if ([...next.values()].some((p) => !p.optional))
		return { stage, path, reason: 'unexpected required prop' } as const;
	return { stage, path, reason: 'unexpected optional prop' } as const;
}

/** Never include candidate keys, type text, values or diagnostics in repair facts. */
export function apiCompatibility(
	path: string,
	file: ts.SourceFile | undefined,
	source: string,
	load: (path: string) => ts.SourceFile | undefined
) {
	const original = expanded(file, false);
	const expected = pinnedImports(path, file, original, load);
	return mismatch(path, original.props, candidateProps(path, source, expected));
}
