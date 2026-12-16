// @harness-uid u_towyysi4n7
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
	if (!ts.isObjectBindingPattern(node.name)) unsupported();
	const keys = node.name.elements.map((entry) => {
		if (entry.dotDotDotToken) unsupported();
		const key = identifier(entry.propertyName ?? entry.name);
		const field = fields.find((prop) => prop.name === key);
		if (!field) unsupported();
		if (standalone && !safeUiPropDefault(entry.initializer, field.type, field.optional))
			unsupported();
		return key;
	});
	if (keys.length !== fields.length || fields.some((f) => !keys.includes(f.name))) unsupported();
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
			if (!d.type) unsupported();
			const type = signature(d.type, scope);
			if (standalone && !safeUiPropDefault(d.initializer, type, false)) unsupported();
			return { name: identifier(d.name), type, optional: !!d.initializer };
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
