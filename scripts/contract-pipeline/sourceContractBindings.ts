// @harness-uid u_h2cj5iwl23
import ts from 'typescript';
import type { Draft } from './pipeline.types';

export function sourceContractBindings(files: Record<string, string>) {
	const uses = new Set<string>();
	const provides = new Set<string>();
	for (const [path, source] of Object.entries(files)) {
		const text = path.endsWith('.svelte')
			? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
					.map((match) => match[1])
					.join('\n')
			: source;
		if (path.endsWith('.svelte')) provides.add('default');
		const file = ts.createSourceFile(path + '.ts', text, ts.ScriptTarget.Latest, false);
		for (const statement of file.statements) {
			if (ts.isImportDeclaration(statement)) collectImports(statement, uses);
			else collectExports(statement, provides);
		}
	}
	return { uses: [...uses].sort(), provides: [...provides].sort() };
}

function collectImports(stmt: ts.ImportDeclaration, uses: Set<string>) {
	const clause = stmt.importClause;
	if (!ts.isStringLiteral(stmt.moduleSpecifier) || clause?.isTypeOnly) return;
	const origin = stmt.moduleSpecifier.text;
	if (!clause) uses.add(origin);
	if (clause?.name) uses.add('default from ' + origin);
	const bindings = clause?.namedBindings;
	if (bindings && ts.isNamespaceImport(bindings)) uses.add('* from ' + origin);
	if (bindings && ts.isNamedImports(bindings)) {
		for (const member of bindings.elements) {
			if (!member.isTypeOnly)
				uses.add((member.propertyName ?? member.name).text + ' from ' + origin);
		}
	}
}

function collectExports(stmt: ts.Statement, provides: Set<string>) {
	if (ts.isExportAssignment(stmt)) {
		provides.add('default');
		return;
	}
	if (ts.isExportDeclaration(stmt) && !stmt.isTypeOnly) {
		const clause = stmt.exportClause;
		if (clause && ts.isNamedExports(clause)) {
			for (const name of clause.elements) if (!name.isTypeOnly) provides.add(name.name.text);
		} else if (clause && ts.isNamespaceExport(clause)) provides.add(clause.name.text);
		else if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier))
			provides.add('* from ' + stmt.moduleSpecifier.text);
		return;
	}
	if (
		!ts.canHaveModifiers(stmt) ||
		!ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
	)
		return;
	if (ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) {
		provides.add('default');
		return;
	}
	if (
		(ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt) || ts.isEnumDeclaration(stmt)) &&
		stmt.name
	)
		provides.add(stmt.name.text);
	if (ts.isVariableStatement(stmt)) {
		for (const item of stmt.declarationList.declarations)
			if (ts.isIdentifier(item.name)) provides.add(item.name.text);
	}
}

export function checkAssertionTable(draft: Draft, bindings: NonNullable<Draft['sourceBindings']>) {
	for (const section of ['uses', 'provides'] as const) {
		const actual = draft.sourceBindings?.[section];
		if (!actual || JSON.stringify([...actual].sort()) !== JSON.stringify(bindings[section]))
			throw new Error(
				'Source-derived ' + section + ' must match exactly: ' + JSON.stringify(bindings[section])
			);
	}
	const ids = new Set<string>();
	for (const row of draft.exampleTests) {
		if (!row.caseId || !row.call || !row.kind || !row.subject || ids.has(row.caseId))
			throw new Error(
				'Every assertion row needs a unique caseId, call/render, kind, subject, fixture and exact expected value.'
			);
		ids.add(row.caseId);
		if (!row.evidence) continue;
		if (!row.evidence.values.length && !row.evidence.throws)
			throw new Error(row.caseId + ': list the exact values or thrown error to verify.');
		if (
			/\b(?:click|dblclick|tap|fill|type into|press|select option|drag|dispatch (?:a |the )?click)\b/i.test(
				row.call
			) &&
			row.evidence.lane !== 'browser' &&
			/\b(?:button|link|input|element|render|page|component|tab|role|menu|screen|browser)\b/i.test(
				row.call + ' ' + row.arrange
			)
		)
			throw new Error(row.caseId + ': real browser actions require the browser lane.');
	}
	const missing = [
		...draft.contract.errors.map(({ name }) => ['error', name]),
		...draft.contract.inputs
			.filter((item) => Object.hasOwn(item, 'default'))
			.map(({ name }) => ['default', name])
	].filter(
		([kind, name]) => !draft.exampleTests.some((row) => row.kind === kind && row.subject === name)
	);
	if (missing.length)
		throw new Error('Assertion table is missing error/default cases: ' + JSON.stringify(missing));
}
