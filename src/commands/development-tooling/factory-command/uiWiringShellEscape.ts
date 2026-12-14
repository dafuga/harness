import ts from 'typescript';
import type { InteractiveScriptInfo } from './uiInteractiveScriptRules.types';

const ALLOWED_REF_TYPES = new Set(['HTMLElement', 'HTMLButtonElement']);

function isAllowedRefType(typeNode: ts.TypeNode | undefined): boolean {
	if (!typeNode || !ts.isUnionTypeNode(typeNode)) return false;
	let sawElement = false;
	for (const part of typeNode.types) {
		if (part.kind === ts.SyntaxKind.NullKeyword || part.kind === ts.SyntaxKind.UndefinedKeyword) continue;
		if (ts.isLiteralTypeNode(part) && part.literal.kind === ts.SyntaxKind.NullKeyword) continue;
		if (ts.isTypeReferenceNode(part) && ts.isIdentifier(part.typeName) && ALLOWED_REF_TYPES.has(part.typeName.text)) {
			sawElement = true;
			continue;
		}
		return false;
	}
	return sawElement;
}

function isNullOrUndefinedInit(expr: ts.Expression | undefined): boolean {
	if (!expr) return true;
	if (expr.kind === ts.SyntaxKind.NullKeyword) return true;
	if (ts.isIdentifier(expr) && expr.text === 'undefined') return true;
	if (
		ts.isCallExpression(expr) &&
		ts.isIdentifier(expr.expression) &&
		expr.expression.text === '$state' &&
		expr.arguments.length === 1 &&
		isNullOrUndefinedInit(expr.arguments[0])
	) {
		return true;
	}
	return false;
}

/** Allow `let moreBtn: HTMLButtonElement | null = null;` (for `bind:this` on `#nav-more`) in shell. */
export function parseShellBindRef(s: ts.Statement): string | undefined {
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length) {
		return undefined;
	}
	if ((s.declarationList.flags & ts.NodeFlags.Const) !== 0) return undefined;
	const decl = s.declarationList.declarations[0];
	if (!ts.isIdentifier(decl.name)) return undefined;
	const typeNode =
		decl.type ??
		(decl.initializer && ts.isCallExpression(decl.initializer) ? decl.initializer.typeArguments?.[0] : undefined);
	if (!isAllowedRefType(typeNode) || !isNullOrUndefinedInit(decl.initializer)) return undefined;
	return decl.name.text;
}

function isEscapeKeyCondition(expr: ts.Expression, paramName: string, localStates: ReadonlySet<string>): boolean {
	const checkEq = (n: ts.Expression): boolean => {
		if (!ts.isBinaryExpression(n)) return false;
		if (n.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken) return false;
		const left = n.left.getText().replace(/\s+/g, '');
		const right = n.right.getText().replace(/\s+/g, '');
		const keyExpr = `${paramName}.key`;
		return (
			(left === keyExpr && (right === "'Escape'" || right === '"Escape"')) ||
			(right === keyExpr && (left === "'Escape'" || left === '"Escape"'))
		);
	};
	if (checkEq(expr)) return true;
	if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
		if (checkEq(expr.left) && ts.isIdentifier(expr.right) && localStates.has(expr.right.text)) return true;
		if (checkEq(expr.right) && ts.isIdentifier(expr.left) && localStates.has(expr.left.text)) return true;
	}
	return false;
}

function isAllowedEscapeBodyStmt(
	stmt: ts.Statement,
	paramName: string,
	localStates: ReadonlySet<string>,
	bindRefs: ReadonlySet<string>,
	seen: { closed: boolean; focused: boolean }
): boolean {
	if (ts.isExpressionStatement(stmt)) {
		const e = stmt.expression;
		// e.preventDefault()
		if (ts.isCallExpression(e) && e.arguments.length === 0 && ts.isPropertyAccessExpression(e.expression)) {
			const obj = e.expression.expression;
			const prop = e.expression.name.text;
			if (ts.isIdentifier(obj) && obj.text === paramName && prop === 'preventDefault') return true;
			if (ts.isIdentifier(obj) && bindRefs.has(obj.text) && prop === 'focus') {
				seen.focused = true;
				return true;
			}
		}
		// moreOpen = false
		if (
			ts.isBinaryExpression(e) &&
			e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			ts.isIdentifier(e.left) &&
			localStates.has(e.left.text) &&
			e.right.kind === ts.SyntaxKind.FalseKeyword
		) {
			seen.closed = true;
			return true;
		}
		return false;
	}
	// if (moreBtn) moreBtn.focus();
	if (ts.isIfStatement(stmt) && !stmt.elseStatement && ts.isIdentifier(stmt.expression) && bindRefs.has(stmt.expression.text)) {
		const inner = ts.isBlock(stmt.thenStatement) ? stmt.thenStatement.statements : [stmt.thenStatement];
		return (
			inner.length === 1 &&
			isAllowedEscapeBodyStmt(inner[0], paramName, localStates, bindRefs, seen)
		);
	}
	return false;
}

/** Allow at most ONE Escape handler in shell that closes a local toggle and restores focus to a bind:this ref. */
export function parseShellEscapeFocusHandler(
	s: ts.Statement,
	localStates: ReadonlySet<string>,
	bindRefs: ReadonlySet<string>
): string | undefined {
	if (!ts.isFunctionDeclaration(s) || !s.name || s.parameters.length !== 1 || !s.body) return undefined;
	if (s.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return undefined;
	const param = s.parameters[0];
	if (!ts.isIdentifier(param.name)) return undefined;
	if (s.body.statements.length !== 1) return undefined;
	const only = s.body.statements[0];
	if (!ts.isIfStatement(only) || only.elseStatement) return undefined;
	if (!isEscapeKeyCondition(only.expression, param.name.text, localStates)) return undefined;
	const bodyStmts = ts.isBlock(only.thenStatement) ? only.thenStatement.statements : [only.thenStatement];
	if (bodyStmts.length === 0 || bodyStmts.length > 3) return undefined;
	const seen = { closed: false, focused: false };
	for (const st of bodyStmts) {
		if (!isAllowedEscapeBodyStmt(st, param.name.text, localStates, bindRefs, seen)) return undefined;
	}
	return seen.closed ? s.name.text : undefined;
}

/** Register shell bind:this ref or single Escape+focus handler into interactiveInfo. */
export function handleShellEscapeStatement(
	s: ts.Statement,
	state: { localStates: Set<string>; props: Set<string>; interactiveInfo: InteractiveScriptInfo },
	onErr: (node: ts.Node, message: string) => void
): boolean {
	const refName = parseShellBindRef(s);
	if (refName) {
		if (state.interactiveInfo.bindRefs.size >= 1) {
			onErr(s, `shell allows at most one bind:this ref for Escape focus return (already declared "${[...state.interactiveInfo.bindRefs][0]}")`);
			return true;
		}
		if (state.props.has(refName) || state.localStates.has(refName)) {
			onErr(s, `duplicate ref "${refName}"`);
		}
		state.interactiveInfo.bindRefs.add(refName);
		return true;
	}
	const handlerName = parseShellEscapeFocusHandler(s, state.localStates, state.interactiveInfo.bindRefs);
	if (handlerName) {
		if (state.interactiveInfo.localHandlers.size >= 1) {
			onErr(s, `shell allows at most one Escape handler (already declared "${[...state.interactiveInfo.localHandlers.keys()][0]}")`);
			return true;
		}
		state.interactiveInfo.localHandlers.set(handlerName, new Set());
		return true;
	}
	return false;
}
