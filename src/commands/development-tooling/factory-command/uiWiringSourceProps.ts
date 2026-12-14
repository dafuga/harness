import ts from 'typescript';

function isSafeStaticDefault(init: ts.Expression): boolean {
	if (
		ts.isStringLiteral(init) ||
		ts.isNoSubstitutionTemplateLiteral(init) ||
		ts.isNumericLiteral(init) ||
		init.kind === ts.SyntaxKind.TrueKeyword ||
		init.kind === ts.SyntaxKind.FalseKeyword ||
		init.kind === ts.SyntaxKind.NullKeyword
	) {
		return true;
	}
	if (
		ts.isPrefixUnaryExpression(init) &&
		(init.operator === ts.SyntaxKind.MinusToken || init.operator === ts.SyntaxKind.PlusToken) &&
		ts.isNumericLiteral(init.operand)
	) {
		return true;
	}
	if (ts.isIdentifier(init) && init.text === 'undefined') return true;
	if (ts.isArrayLiteralExpression(init) && init.elements.length === 0) return true;
	if (ts.isObjectLiteralExpression(init)) {
		return init.properties.every(
			(p) =>
				ts.isPropertyAssignment(p) &&
				!ts.isComputedPropertyName(p.name) &&
				isSafeStaticDefault(p.initializer)
		);
	}
	if (ts.isArrowFunction(init) && init.parameters.length === 0) {
		if (ts.isBlock(init.body)) return init.body.statements.length === 0;
		const body = ts.isParenthesizedExpression(init.body) ? init.body.expression : init.body;
		return isSafeStaticDefault(body);
	}
	return false;
}

export function formatScriptRuleIssue(file: ts.SourceFile, node: ts.Node, message: string): string {
	const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
	const snippet = node.getText(file).replace(/\s+/g, ' ').trim().slice(0, 80);
	return `Line ${line}: ${message} (found "${snippet}")`;
}

export function scriptRuleError(file: ts.SourceFile, node: ts.Node, message: string): never {
	throw new Error(formatScriptRuleIssue(file, node, message));
}

export function propNames(
	file: ts.SourceFile,
	s: ts.Statement,
	allowDefaults = false,
	reportIssue?: (node: ts.Node, message: string) => void
): Array<{ name: string; hasDefault: boolean }> {
	const fail = (node: ts.Node, message: string) => {
		if (reportIssue) reportIssue(node, message);
		else scriptRuleError(file, node, message);
	};
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length) {
		fail(
			s,
			'unsupported <script> statement; only type-only imports, approved catalog component imports, and one typed $props() destructuring are allowed in <script> (move helpers/formatting into inline template expressions or import { formatTime, timeLabel, displayTime } from "$reports/helpers/strings/formatTime")'
		);
		return [];
	}
	const d = s.declarationList.declarations[0];
	if (d.initializer?.getText(file) !== '$props()' || !ts.isObjectBindingPattern(d.name)) {
		fail(
			s,
			'unsupported variable declaration in <script>; only one typed object destructuring let { ... }: Props = $props() is allowed (do not declare const/let lookup tables like STATUS_MAP or MONTHS in <script> — import { statusLabel } from "$reports/helpers/strings/humanize" for status labels and { formatTime, timeLabel, displayTime } from "$reports/helpers/strings/formatTime" for dates)'
		);
		return [];
	}
	const out: Array<{ name: string; hasDefault: boolean }> = [];
	for (const item of d.name.elements) {
		if (!ts.isIdentifier(item.name) || item.propertyName || item.dotDotDotToken) {
			fail(item, 'rest (...rest) or renamed alias (a: b) is not allowed in $props(); destructure each prop name directly');
			continue;
		}
		if (item.initializer && !allowDefaults && !isSafeStaticDefault(item.initializer)) {
			fail(item, "non-static default in $props(); use only static defaults ('', 0, false, null, [], {}, { dayIndex: 0 }, () => {}, async () => ({}))");
		}
		out.push({ name: item.name.text, hasDefault: Boolean(item.initializer) });
	}
	return out;
}

export function typeOnly(s: ts.Statement, allowProjectTypes = false): boolean {
	if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) return true;
	if (!ts.isImportDeclaration(s)) return false;
	const specifier = s.moduleSpecifier.getText();
	const isRelative = specifier.startsWith("'./") || specifier.startsWith('"./');
	const isProjectType = allowProjectTypes && /^['"](?:\.\.?\/|\$(?:reports|lib|hub)\/)/.test(specifier);
	if (!isRelative && !isProjectType) return false;
	const clause = s.importClause;
	if (!clause || clause.name) return false;
	if (clause.isTypeOnly) return true;
	const list = clause.namedBindings;
	return !!list && ts.isNamedImports(list) && list.elements.length > 0 && list.elements.every((el) => el.isTypeOnly);
}
