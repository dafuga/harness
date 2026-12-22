// Read the local Svelte sources as data. Never import a component just to inspect it.
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import type { Candidate, Intent, Part, View } from './contracts';
import { checkPorts } from './compose';
export { componentCatalog, componentSnapshot, type ComponentChange } from './components';

function parse(path: string, source: string) {
	return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}
function declared(file: ts.SourceFile, name: string) {
	for (const node of file.statements) {
		if (ts.isInterfaceDeclaration(node) && node.name.text === name && !node.heritageClauses)
			return node.members;
		if (
			ts.isTypeAliasDeclaration(node) &&
			node.name.text === name &&
			ts.isTypeLiteralNode(node.type)
		)
			return node.type.members;
	}
}
function members(file: ts.SourceFile, type?: ts.TypeNode) {
	if (!type) return;
	if (ts.isTypeLiteralNode(type)) return type.members;
	if (!ts.isTypeReferenceNode(type)) return;
	const name = type.typeName.getText();
	const local = declared(file, name);
	if (local) return local;
	for (const node of file.statements) {
		if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
		const imports = node.importClause?.namedBindings;
		if (!imports || !ts.isNamedImports(imports)) continue;
		const entry = imports.elements.find((item) => item.name.text === name);
		const ref = node.moduleSpecifier.text;
		if (!entry || !ref.startsWith('./') || ref.includes('..')) continue;
		const path = resolve(dirname(file.fileName), ref + '.ts');
		if (existsSync(path))
			return declared(parse(path, readFileSync(path, 'utf8')), entry.propertyName?.text ?? name);
	}
}
function contract(file: ts.SourceFile) {
	for (const statement of file.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const dec of statement.declarationList.declarations) {
			const init = dec.initializer;
			if (!init || !ts.isCallExpression(init) || init.expression.getText() !== '$props') continue;
			const fields = members(file, dec.type ?? init.typeArguments?.[0]);
			if (!fields) return;
			const props: string[] = [],
				slots: string[] = [],
				required: string[] = [];
			const types: Record<string, string> = Object.create(null);
			for (const field of fields) {
				if (!ts.isPropertySignature(field) || !ts.isIdentifier(field.name) || !field.type) return;
				const name = field.name.text;
				const type = field.type.getText();
				types[name] = type;
				if (/\bSnippet\b/.test(type)) {
					if (/Snippet\s*</.test(type)) return;
					slots.push(name);
				} else props.push(name);
				if (!field.questionToken) required.push(name);
			}
			return { props, slots, required, types };
		}
	}
}
export function inventory(root: string, aliases: Record<string, string> = {}) {
	const users = new Map<string, Set<string>>();
	const items: Candidate[] = [];
	for (const source of readdirSync(root, { recursive: true, encoding: 'utf8' })
		.filter((s) => s.endsWith('.svelte'))
		.sort()) {
		const path = resolve(root, source);
		const text = readFileSync(path, 'utf8');
		const scripts = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
		const file = parse(path, scripts.map((m) => m[1]).join('\n'));
		for (const node of file.statements) {
			if (
				!ts.isImportDeclaration(node) ||
				node.importClause?.isTypeOnly ||
				!ts.isStringLiteral(node.moduleSpecifier)
			)
				continue;
			const ref = node.moduleSpecifier.text;
			if (!ref.endsWith('.svelte')) continue;
			const alias = Object.keys(aliases).find((key) => ref.startsWith(key + '/'));
			if (!alias && !ref.startsWith('.')) continue;
			const full = alias
				? resolve(aliases[alias]!, ref.slice(alias.length + 1))
				: resolve(dirname(path), ref);
			const target = relative(root, full);
			if (!users.has(target)) users.set(target, new Set());
			users.get(target)!.add(source);
		}
		const fields = contract(file);
		const tier = text.match(/@harness-tier (\w+)/)?.[1] ?? 'unclassified';
		items.push({
			source,
			name: basename(source, '.svelte'),
			tier,
			usedBy: [],
			...(fields ?? { props: [], unsupported: 'Needs contract review' })
		});
	}
	for (const item of items) item.usedBy = [...(users.get(item.source) ?? [])];
	return items;
}
const words = (s: string) =>
	s
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
const regions = ['header', 'feedback', 'body', 'footer'];
export function design(items: Candidate[], brief: Intent[], prefix: string) {
	const catalog: Record<string, Part> = {};
	const decisions: {
		role: string;
		action: string;
		options: string[];
		inputs: string[];
		slots: string[];
	}[] = [];
	function layout(nodes: Intent[]): View[] {
		const rank = (i: Intent) => regions.indexOf(i.region ?? 'body');
		return [...nodes]
			.sort((a, b) => rank(a) - rank(b))
			.flatMap(({ role, region, slots, ...node }) => {
				const terms = words(role);
				if (!terms.length) throw Error('Missing design role');
				const inputs = Object.keys(node.props ?? {}),
					names = Object.keys(slots ?? {});
				const namesOf = (c: Candidate) => [c.name, ...(c.aliases ?? [])].map(words);
				const related = items.filter((c) =>
					namesOf(c).some((name) => terms.every((t) => name.includes(t)))
				);
				const compatible = related.filter((c) => {
					if (c.unsupported) return false;
					try {
						checkPorts(inputs, c.props, []);
						checkPorts(names, c.slots ?? [], []);
						checkPorts([...inputs, ...names], [...c.props, ...(c.slots ?? [])], c.required ?? []);
						return true;
					} catch {
						return false;
					}
				});
				const exact = compatible.filter((c) =>
					namesOf(c).some(
						(name) => name.length === terms.length && terms.every((t) => name.includes(t))
					)
				);
				const options = exact.length ? exact : compatible;
				const action = options.length === 1 ? 'reuse' : related.length ? 'review' : 'propose';
				decisions.push({
					role,
					action,
					inputs,
					slots: names,
					options: (options.length ? options : related).map((c) => c.source)
				});
				if (action !== 'reuse') return [];
				const choice = options[0]!;
				const source = prefix + choice.source;
				if (Object.hasOwn(catalog, choice.name) && catalog[choice.name]!.source !== source)
					throw Error('Name collision');
				catalog[choice.name] = {
					source,
					props: choice.props,
					slots: choice.slots,
					required: choice.required
				};
				return [
					{
						component: choice.name,
						...node,
						slots: Object.fromEntries(Object.entries(slots ?? {}).map(([k, v]) => [k, layout(v)]))
					}
				];
			});
	}
	const views = layout(brief);
	return { catalog, decisions, views: decisions.every((d) => d.action === 'reuse') ? views : null };
}

// Resolve the layout before choosing page components. Creation is deferred until rendering succeeds.
export function resolveLayout<T extends { name: string; pattern: string }>(
	directory: string,
	defaults: T,
	validate: (raw: unknown) => T,
	pattern?: string
) {
	if (!/^[A-Za-z][A-Za-z0-9-]{0,60}$/.test(defaults.name)) throw Error('Invalid layout name');
	const path = resolve(directory, defaults.name.toLowerCase() + '.json');
	const exists = existsSync(path);
	const config = validate(exists ? JSON.parse(readFileSync(path, 'utf8')) : defaults);
	if (config.name.toLowerCase() !== defaults.name.toLowerCase()) throw Error('Wrong layout name');
	if (pattern && config.pattern !== pattern)
		throw Error('Layout already exists with a different pattern. Choose another name.');
	return {
		path,
		config,
		created: !exists,
		save() {
			if (exists) return;
			mkdirSync(directory, { recursive: true });
			writeFileSync(path, JSON.stringify(config, null, 2), { flag: 'wx' });
		}
	};
}
