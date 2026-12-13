// @harness-uid u_kw7hf3onif
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

function readLocal(root: string, rel: string): string | undefined {
	try {
		const info = lstatSync(join(root, rel));
		if (info.isSymbolicLink() || !info.isFile() || info.size > 2 * 1024 * 1024) return undefined;
		return readFileSync(join(root, rel), 'utf8');
	} catch {
		return undefined;
	}
}
function parsePropInterface(source: string, typeName: string): Map<string, string> | null {
	const file = ts.createSourceFile('props.ts', source, ts.ScriptTarget.Latest, true);
	const collect = (members: readonly ts.TypeElement[]) => {
		const out = new Map<string, string>();
		for (const m of members)
			if (ts.isPropertySignature(m) && ts.isIdentifier(m.name) && m.type)
				out.set(m.name.text, m.type.getText(file).replace(/\s+/g, ' ').trim());
		return out;
	};
	for (const stmt of file.statements) {
		if (ts.isInterfaceDeclaration(stmt) && stmt.name.text === typeName)
			return collect(stmt.members);
		if (
			ts.isTypeAliasDeclaration(stmt) &&
			stmt.name.text === typeName &&
			ts.isTypeLiteralNode(stmt.type)
		)
			return collect(stmt.type.members);
	}
	return null;
}
const propCache = new Map<string, Map<string, string> | null>();
export function componentPropTypes(root: string, component: string): Map<string, string> | null {
	const key = root + '\0' + component;
	if (propCache.has(key)) return propCache.get(key) ?? null;
	let result: Map<string, string> | null = null;
	const source = readLocal(root, component);
	const decl = source ? /:\s*([A-Za-z]\w*)\s*=\s*\$props\(\)/.exec(source) : null;
	if (source && !decl) result = parsePropInterface(source, 'Props');
	else if (source && decl) {
		const sibling = readLocal(root, component.replace(/\.svelte$/, '.types.ts'));
		result = sibling ? parsePropInterface(sibling, decl[1]) : null;
	}
	propCache.set(key, result);
	return result;
}
