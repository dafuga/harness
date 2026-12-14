import { existsSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { safeUiPropDefault } from './factoryUiPropDefaults';
import {
	identifier,
	propFields,
	signature,
	unsupported,
	type Scope,
	type UiTypeResolver
} from './factoryUiPropTypes';
import {
	propsDeclaration,
	propsType
} from '../../../services/development-tooling/source-index-service/componentSyntax';

function runeProps(node: ts.VariableDeclaration, standalone: boolean, scope: Scope) {
	const fields = propFields(propsType(node), scope, new Set());
	if (!ts.isObjectBindingPattern(node.name)) {
		unsupported(`${scope.path}: $props() must use object destructuring`);
	}
	const keys = node.name.elements.map((entry) => {
		if (entry.dotDotDotToken) {
			unsupported(`${scope.path}: rest element in $props() is not allowed`);
		}
		const key = identifier(entry.propertyName ?? entry.name, scope);
		const field = fields.find((prop) => prop.name === key);
		if (!field) {
			unsupported(`${scope.path}: prop "${key}" is destructured in $props() but absent from its type`);
		}
		if (standalone && !safeUiPropDefault(entry.initializer, field.type, field.optional)) {
			unsupported(`${scope.path}: prop "${key}" (${field.type}) requires a safe static default`);
		}
		return key;
	});
	const missing = fields.filter((f) => !keys.includes(f.name) && (standalone || !f.optional));
	if (missing.length) {
		const desc = missing.map((f) => `"${f.name}" (${f.type})`).join(', ');
		unsupported(`${scope.path}: prop(s) ${desc} declared in type but not destructured in $props()`);
	}
	return fields;
}

function legacyProps(file: ts.SourceFile, standalone: boolean, scope: Scope) {
	return file.statements.flatMap((s) => {
		if (
			!ts.isVariableStatement(s) ||
			!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
		)
			return [];
		if (!(s.declarationList.flags & ts.NodeFlags.Let)) return [];
		return s.declarationList.declarations.map((d) => {
			const name = identifier(d.name, scope);
			if (!d.type) unsupported(`${scope.path}: legacy prop "${name}" has no type annotation`);
			const type = signature(d.type, scope);
			if (standalone && !safeUiPropDefault(d.initializer, type, false)) {
				unsupported(`${scope.path}: legacy prop "${name}" (${type}) requires a safe static default`);
			}
			return { name, type, optional: !!d.initializer };
		});
	});
}

/** Read the instance script syntactically. No module evaluation, resolution or compiler host. */
export function uiInstance(source: string) {
	const instance = parse(source, { modern: true }).instance;
	if (!instance) return undefined;
	const { start, end } = instance.content as typeof instance.content & {
		start: number;
		end: number;
	};
	const file = ts.createSourceFile(
		'component.ts',
		source.slice(start, end),
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
	if (
		(file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length
	)
		unsupported();
	return file;
}
export function uiProps(
	source: string,
	standalone = false,
	resolve?: UiTypeResolver,
	fromPath?: string
) {
	const file = uiInstance(source);
	if (!file) return [];
	const scope: Scope = {
		file,
		path: fromPath ?? file.fileName,
		resolve,
		expanding: new Set<string>()
	};
	const node = propsDeclaration(file);
	const legacy = legacyProps(file, standalone, scope);
	if (node && legacy.length) unsupported();
	return node ? runeProps(node, standalone, scope) : legacy;
}

/** Resolve relative `.types.ts` / `.ts` imports from in-memory bundle/locked files, an optional fallback (e.g. git), or disk roots. */
export function createUiTypeResolver(options: {
	files?: ReadonlyMap<string, string>;
	roots?: readonly string[];
	fallback?: UiTypeResolver;
}): UiTypeResolver {
	const cache = new Map<string, ts.SourceFile | undefined>();
	const toSource = (path: string, content: string) =>
		ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	return (specifier: string, fromPath: string) => {
		const key = `${fromPath}\0${specifier}`;
		if (cache.has(key)) return cache.get(key);
		if (specifier.startsWith('./') || specifier.startsWith('../')) {
			const base = posix.normalize(posix.join(posix.dirname(fromPath), specifier));
			const candidates = base.endsWith('.ts')
				? [base]
				: [base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`];
			for (const cand of candidates) {
				const mem = options.files?.get(cand);
				if (mem !== undefined) {
					const sf = toSource(cand, mem);
					cache.set(key, sf);
					return sf;
				}
			}
			const fb = options.fallback?.(specifier, fromPath);
			if (fb) {
				cache.set(key, fb);
				return fb;
			}
			for (const root of options.roots ?? []) {
				if (!root) continue;
				for (const cand of candidates) {
					const full = resolve(root, cand);
					if (!existsSync(full)) continue;
					try {
						const sf = toSource(cand, readFileSync(full, 'utf8'));
						cache.set(key, sf);
						return sf;
					} catch {
						// Unreadable file; try next candidate.
					}
				}
			}
			cache.set(key, undefined);
			return undefined;
		}
		const fb = options.fallback?.(specifier, fromPath);
		cache.set(key, fb);
		return fb;
	};
}
