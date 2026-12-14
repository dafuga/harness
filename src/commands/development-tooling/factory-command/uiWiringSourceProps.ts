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
	if (ts.isIdentifier(init) && init.text === 'undefined') return true;
	if (ts.isArrayLiteralExpression(init) && init.elements.length === 0) return true;
	if (ts.isObjectLiteralExpression(init) && init.properties.length === 0) return true;
	return (
		ts.isArrowFunction(init) &&
		init.parameters.length === 0 &&
		ts.isBlock(init.body) &&
		init.body.statements.length === 0
	);
}

export function scriptRuleError(file: ts.SourceFile, node: ts.Node, message: string): never {
	const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
	const snippet = node.getText(file).replace(/\s+/g, ' ').trim().slice(0, 80);
	throw new Error(`Line ${line}: ${message} (found "${snippet}")`);
}

export function propNames(
	file: ts.SourceFile,
	s: ts.Statement,
	allowDefaults = false
): Array<{ name: string; hasDefault: boolean }> {
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length) {
		scriptRuleError(
			file,
			s,
			'unsupported <script> statement; only type-only imports, approved catalog component imports, and one typed $props() destructuring are allowed in <script> (move helpers/formatting into inline template expressions)'
		);
	}
	const d = s.declarationList.declarations[0];
	if (d.initializer?.getText(file) !== '$props()' || !ts.isObjectBindingPattern(d.name)) {
		scriptRuleError(
			file,
			s,
			'unsupported variable declaration in <script>; only one typed object destructuring let { ... }: Props = $props() is allowed (no const/let helpers or $derived in <script>)'
		);
	}
	return d.name.elements.map((item) => {
		if (!ts.isIdentifier(item.name) || item.propertyName || item.dotDotDotToken) {
			scriptRuleError(file, item, 'rest (...rest) or renamed alias (a: b) is not allowed in $props(); destructure each prop name directly');
		}
		if (item.initializer && !allowDefaults && !isSafeStaticDefault(item.initializer)) {
			scriptRuleError(file, item, "non-static default in $props(); use only static defaults ('', 0, false, null, [], {}, () => {})");
		}
		return { name: item.name.text, hasDefault: Boolean(item.initializer) };
	});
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
