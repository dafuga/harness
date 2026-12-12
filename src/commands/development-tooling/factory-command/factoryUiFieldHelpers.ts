import { UnsupportedFieldUsage } from './uiFieldRefusal';
import ts from 'typescript';

const scalar = new Set([
	ts.SyntaxKind.StringKeyword,
	ts.SyntaxKind.NumberKeyword,
	ts.SyntaxKind.BooleanKeyword,
	ts.SyntaxKind.UndefinedKeyword
]);

// Type declarations from candidate scripts are absent from this program. Named arguments can
// resolve only to the pinned aliases, never to a component's own replacement for an imported type.
function verifiedType(type: ts.TypeNode, checker: ts.TypeChecker): boolean {
	if (scalar.has(type.kind)) return true;
	if (ts.isArrayTypeNode(type)) return verifiedType(type.elementType, checker);
	if (ts.isUnionTypeNode(type)) return type.types.every((member) => verifiedType(member, checker));
	if (!ts.isTypeReferenceNode(type) || type.typeArguments || !ts.isIdentifier(type.typeName))
		return false;
	return pinnedAlias(type.typeName, checker);
}
function pinnedAlias(name: ts.Identifier, checker: ts.TypeChecker) {
	const declarations = checker.getSymbolAtLocation(name)?.declarations;
	return (
		declarations?.length === 1 &&
		ts.isTypeAliasDeclaration(declarations[0]) &&
		name.text !== 'Snippet'
	);
}

function signature(fn: ts.FunctionDeclaration | ts.ArrowFunction, checker: ts.TypeChecker) {
	if (fn.modifiers?.length || fn.typeParameters || fn.asteriskToken)
		throw new UnsupportedFieldUsage();
	if (fn.type && !verifiedType(fn.type, checker)) throw new UnsupportedFieldUsage();
	for (const p of fn.parameters) checkParameter(p, checker);
}
function checkParameter(p: ts.ParameterDeclaration, checker: ts.TypeChecker) {
	if (p.dotDotDotToken || p.initializer || p.modifiers) throw new UnsupportedFieldUsage();
	if (p.type && !verifiedType(p.type, checker)) throw new UnsupportedFieldUsage();
}

const mutations = new Set([
	ts.SyntaxKind.PlusPlusToken,
	ts.SyntaxKind.MinusMinusToken,
	ts.SyntaxKind.DeleteExpression,
	ts.SyntaxKind.AwaitExpression,
	ts.SyntaxKind.YieldExpression,
	ts.SyntaxKind.TaggedTemplateExpression,
	ts.SyntaxKind.ThisKeyword,
	ts.SyntaxKind.ClassExpression,
	ts.SyntaxKind.GetAccessor,
	ts.SyntaxKind.SetAccessor,
	ts.SyntaxKind.MethodDeclaration
]);

function checkStatement(node: ts.Statement) {
	if (ts.isBlock(node) || ts.isReturnStatement(node) || ts.isIfStatement(node)) return;
	if (ts.isVariableStatement(node) && node.declarationList.flags & ts.NodeFlags.Const) return;
	throw new UnsupportedFieldUsage();
}

function checkOperation(node: ts.Node) {
	if (mutations.has(node.kind)) throw new UnsupportedFieldUsage();
	if (ts.isBinaryExpression(node)) {
		const op = node.operatorToken.kind;
		if (op >= ts.SyntaxKind.FirstAssignment && op <= ts.SyntaxKind.LastAssignment)
			throw new UnsupportedFieldUsage();
	}
	if (ts.isPrefixUnaryExpression(node) && mutations.has(node.operator))
		throw new UnsupportedFieldUsage();
	if (ts.isPostfixUnaryExpression(node)) throw new UnsupportedFieldUsage();
	if (ts.isStatement(node)) checkStatement(node);
}

// Only signatures from the memory-only primitive/array interfaces or another checked local helper.
// Re-entering a helper in the active call chain means its termination cannot be verified.
class PureHelpers {
	private readonly active = new Set<ts.Node>();
	private readonly checked = new Set<ts.Node>();
	constructor(private readonly checker: ts.TypeChecker) {}
	verify(fn: ts.FunctionDeclaration | ts.ArrowFunction) {
		if (this.checked.has(fn)) return;
		if (!fn.body && ts.isFunctionDeclaration(fn) && fn.name?.text === 'Boolean') return;
		if (!fn.body || this.active.has(fn)) throw new UnsupportedFieldUsage();
		signature(fn, this.checker);
		this.active.add(fn);
		for (const parameter of fn.parameters) this.walk(parameter.name);
		this.walk(fn.body);
		this.active.delete(fn);
		this.checked.add(fn);
	}
	private walk(node: ts.Node) {
		checkOperation(node);
		if (ts.isVariableDeclaration(node) && node.type && !verifiedType(node.type, this.checker))
			throw new UnsupportedFieldUsage();
		if (ts.isCallExpression(node)) this.call(node);
		if (ts.isArrowFunction(node)) {
			this.verify(node);
			return;
		}
		ts.forEachChild(node, (child) => this.walk(child));
	}
	private call(call: ts.CallExpression) {
		const declaration = this.checker.getResolvedSignature(call)?.declaration;
		if (!declaration || call.typeArguments) throw new UnsupportedFieldUsage();
		if (ts.isFunctionDeclaration(declaration) || ts.isArrowFunction(declaration)) {
			this.verify(declaration);
			return;
		}
		if (!ts.isMethodSignature(declaration) || !ts.isInterfaceDeclaration(declaration.parent))
			throw new UnsupportedFieldUsage();
		if (
			['find', 'map', 'filter', 'some', 'every', 'findIndex', 'findLast', 'reduce'].includes(
				declaration.name.getText()
			) &&
			!ts.isArrowFunction(call.arguments[0])
		)
			throw new UnsupportedFieldUsage();
	}
}

// The scope projection synthesizes an __each callback containing template statements.
// Its children can contain candidate helpers, but the callback itself isn't one.
function templateScope(node: ts.ArrowFunction) {
	const parent = node.parent;
	return (
		ts.isCallExpression(parent) &&
		ts.isIdentifier(parent.expression) &&
		parent.expression.text === '__each'
	);
}

// A direct template event may select a literal in a local typed $state union.
// Never authorize writes to a prop, a member, or inside a helper.
function stateEvent(fn: ts.ArrowFunction, checker: ts.TypeChecker) {
	if (
		fn.parameters.length ||
		!ts.isParenthesizedExpression(fn.parent) ||
		!ts.isExpressionStatement(fn.parent.parent)
	)
		return false;
	const expr = assignment(fn.body);
	if (!expr) return false;
	const { left, right, operatorToken } = expr;
	if (
		!ts.isIdentifier(left) ||
		operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
		!ts.isStringLiteral(right)
	)
		return false;
	const decl = checker.getSymbolAtLocation(left)?.valueDeclaration;
	return isState(decl);
}
function assignment(body: ts.ConciseBody) {
	if (ts.isBlock(body)) {
		if (body.statements.length !== 1 || !ts.isExpressionStatement(body.statements[0]))
			return undefined;
		body = body.statements[0].expression;
	}
	if (ts.isParenthesizedExpression(body)) body = body.expression;
	return ts.isBinaryExpression(body) ? body : undefined;
}
function isState(decl: ts.Declaration | undefined) {
	if (!decl || !ts.isVariableDeclaration(decl)) return false;
	const init = decl.initializer;
	if (!init || !ts.isParenthesizedExpression(init)) return false;
	const call = init.expression;
	return (
		ts.isCallExpression(call) &&
		ts.isIdentifier(call.expression) &&
		call.expression.text === '$state' &&
		call.typeArguments?.length === 1
	);
}
export function checkFieldHelpers(file: ts.SourceFile, checker: ts.TypeChecker) {
	const helpers = new PureHelpers(checker);
	function visit(node: ts.Node) {
		if (ts.isFunctionDeclaration(node) && node.body) {
			helpers.verify(node);
			return;
		}
		if (ts.isArrowFunction(node) && !templateScope(node)) {
			if (stateEvent(node, checker)) return;
			helpers.verify(node);
			return;
		}
		ts.forEachChild(node, visit);
	}
	visit(file);
}
