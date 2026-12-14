// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';

type Segment =
	| { kind: 'text'; value: string }
	| { kind: 'param'; calls: object[]; argName: string; argRoot: string };

const UNSAFE_PREFIX_RE = /^(?:\/\/|https?:|javascript:|data:|vbscript:)/i;
const ID_PROP_RE = /^(?:id|slug|key|name|[a-z]+(?:Id|Slug|Key))$/;

function rootIdentifier(expr: Record<string, unknown>): string | undefined {
	if (expr.type === 'Identifier' && typeof expr.name === 'string') return expr.name;
	if (expr.type === 'ChainExpression' && expr.expression && typeof expr.expression === 'object') {
		return rootIdentifier(expr.expression as Record<string, unknown>);
	}
	if (expr.type === 'MemberExpression' && expr.object && typeof expr.object === 'object') {
		return rootIdentifier(expr.object as Record<string, unknown>);
	}
	return undefined;
}

function isAllowedIdArg(arg: unknown, allowedRoots: ReadonlySet<string>): boolean {
	if (!arg || typeof arg !== 'object') return false;
	const rec = arg as Record<string, unknown>;
	if (rec.type === 'ChainExpression') return isAllowedIdArg(rec.expression, allowedRoots);
	if (rec.type === 'Identifier' && typeof rec.name === 'string') {
		return allowedRoots.has(rec.name) && ID_PROP_RE.test(rec.name);
	}
	if (
		rec.type === 'MemberExpression' &&
		rec.computed === false &&
		(rec.property as Record<string, unknown> | undefined)?.type === 'Identifier'
	) {
		const propName = String((rec.property as Record<string, unknown>).name ?? '');
		const root = rootIdentifier(rec);
		return Boolean(root && allowedRoots.has(root) && ID_PROP_RE.test(propName));
	}
	return false;
}

function unwrapPlainStringCall(arg: Record<string, unknown>, calls: object[]): Record<string, unknown> {
	if (
		arg.type === 'CallExpression' &&
		arg.optional !== true &&
		(arg.callee as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		(arg.callee as Record<string, unknown> | undefined)?.name === 'String' &&
		Array.isArray(arg.arguments) &&
		arg.arguments.length === 1 &&
		arg.arguments[0] &&
		typeof arg.arguments[0] === 'object'
	) {
		calls.push(arg);
		return arg.arguments[0] as Record<string, unknown>;
	}
	return arg;
}

function asEncodeCall(
	expr: unknown,
	allowedRoots: ReadonlySet<string>
): { calls: object[]; argName: string; argRoot: string } | undefined {
	if (!expr || typeof expr !== 'object') return undefined;
	const rec = expr as Record<string, unknown>;
	if (rec.type !== 'CallExpression' || rec.optional === true) return undefined;
	const callee = rec.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'Identifier' || callee.name !== 'encodeURIComponent') return undefined;
	const args = rec.arguments as unknown[] | undefined;
	if (!Array.isArray(args) || args.length !== 1 || !args[0] || typeof args[0] !== 'object') return undefined;
	const calls: object[] = [rec];
	const arg = unwrapPlainStringCall(args[0] as Record<string, unknown>, calls);
	if (!isAllowedIdArg(arg, allowedRoots)) return undefined;
	const argRoot = rootIdentifier(arg) ?? '';
	const unwrapped = arg.type === 'ChainExpression' ? (arg.expression as Record<string, unknown>) : arg;
	const argName =
		unwrapped.type === 'Identifier'
			? String(unwrapped.name ?? '')
			: unwrapped.type === 'MemberExpression' && unwrapped.property
				? `${argRoot}.${String((unwrapped.property as Record<string, unknown>).name ?? '')}`
				: argRoot;
	return { calls, argName, argRoot };
}

function pushText(out: Segment[], value: string): void {
	if (!value) return;
	const prev = out[out.length - 1];
	if (prev?.kind === 'text') prev.value += value;
	else out.push({ kind: 'text', value });
}

function flattenExpr(expr: unknown, allowedRoots: ReadonlySet<string>, out: Segment[]): boolean {
	if (!expr || typeof expr !== 'object') return false;
	const rec = expr as Record<string, unknown>;
	if (rec.type === 'Literal' && typeof rec.value === 'string') {
		pushText(out, rec.value);
		return true;
	}
	if (rec.type === 'BinaryExpression' && rec.operator === '+') {
		return flattenExpr(rec.left, allowedRoots, out) && flattenExpr(rec.right, allowedRoots, out);
	}
	if (rec.type === 'TemplateLiteral') {
		const quasis = (rec.quasis as Array<{ value?: { cooked?: string; raw?: string } }>) ?? [];
		const exprs = (rec.expressions as unknown[]) ?? [];
		for (let i = 0; i < quasis.length; i++) {
			pushText(out, quasis[i]?.value?.cooked ?? quasis[i]?.value?.raw ?? '');
			if (i < exprs.length) {
				const enc = asEncodeCall(exprs[i], allowedRoots);
				if (!enc) return false;
				out.push({ kind: 'param', ...enc });
			}
		}
		return true;
	}
	const enc = asEncodeCall(rec, allowedRoots);
	if (!enc) return false;
	out.push({ kind: 'param', ...enc });
	return true;
}

function flattenHrefAttr(href: AST.Attribute, allowedRoots: ReadonlySet<string>): Segment[] | undefined {
	const out: Segment[] = [];
	if (href.value === true) return undefined;
	if (Array.isArray(href.value)) {
		for (const part of href.value as unknown as Array<Record<string, unknown>>) {
			if (part.type === 'Text' && typeof part.data === 'string') {
				pushText(out, part.data);
			} else if (part.type === 'ExpressionTag') {
				if (!flattenExpr(part.expression, allowedRoots, out)) return undefined;
			} else {
				return undefined;
			}
		}
	} else if (href.value.type === 'ExpressionTag') {
		if (!flattenExpr(href.value.expression, allowedRoots, out)) return undefined;
	} else {
		return undefined;
	}
	if (!out.some((s) => s.kind === 'param')) return undefined;
	const first = out[0];
	if (first?.kind !== 'text' || !first.value.startsWith('/') || UNSAFE_PREFIX_RE.test(first.value)) {
		return undefined;
	}
	return out;
}

function isValidParamSourceForSlot(
	prevText: string,
	routeHasSecondParam: boolean,
	argName: string,
	declaredProps: ReadonlySet<string>
): boolean {
	if (/\/projects\/$/i.test(prevText)) {
		const isProjectScopedPage =
			routeHasSecondParam ||
			declaredProps.has('projectId') ||
			declaredProps.has('overview') ||
			declaredProps.has('project');
		if (isProjectScopedPage) {
			return /^(?:projectId|project\.id|overview\.projectId)$/.test(argName);
		}
	}
	return true;
}

function matchPlannedRoute(
	segments: readonly Segment[],
	plannedRoutes: ReadonlySet<string>,
	declaredProps: ReadonlySet<string>
): string | undefined {
	for (const route of plannedRoutes) {
		if (!route.includes('/:')) continue;
		const pattern: Array<'param' | string> = [];
		let cursor = 0;
		const re = /:[A-Za-z]\w*/g;
		for (let m = re.exec(route); m; m = re.exec(route)) {
			if (m.index > cursor) pattern.push(route.slice(cursor, m.index));
			pattern.push('param');
			cursor = m.index + m[0].length;
		}
		if (cursor < route.length) pattern.push(route.slice(cursor));
		if (pattern.length !== segments.length) continue;
		const paramCount = pattern.filter((p) => p === 'param').length;
		const matches = pattern.every((p, i) => {
			if (p !== 'param') return segments[i].kind === 'text' && segments[i].value === p;
			const seg = segments[i];
			if (seg.kind !== 'param') return false;
			const prev = i > 0 && segments[i - 1].kind === 'text' ? (segments[i - 1] as { value: string }).value : '';
			return isValidParamSourceForSlot(prev, paramCount >= 2, seg.argName, declaredProps);
		});
		if (matches) return route;
	}
	return undefined;
}

function collectDynamicInFragment(
	fragment: AST.Fragment | undefined,
	plannedRoutes: ReadonlySet<string>,
	declaredProps: ReadonlySet<string>,
	allowedRoots: ReadonlySet<string>,
	safeCalls: Set<object>,
	usedProps: Set<string>,
	matched: Map<object, string>
): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	for (const node of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (node.type === 'EachBlock') {
			const nextRoots = new Set(allowedRoots);
			const ctx = node.context as Record<string, unknown> | undefined;
			if (ctx?.type === 'Identifier' && typeof ctx.name === 'string') nextRoots.add(ctx.name);
			collectDynamicInFragment(node.body as AST.Fragment, plannedRoutes, declaredProps, nextRoots, safeCalls, usedProps, matched);
			collectDynamicInFragment(node.fallback as AST.Fragment, plannedRoutes, declaredProps, allowedRoots, safeCalls, usedProps, matched);
			continue;
		}
		if (node.type === 'RegularElement') {
			const el = node as unknown as AST.RegularElement;
			if (el.name === 'a') {
				const href = el.attributes.find(
					(a): a is AST.Attribute => a.type === 'Attribute' && a.name === 'href'
				);
				if (href) {
					const segs = flattenHrefAttr(href, allowedRoots);
					const route = segs ? matchPlannedRoute(segs, plannedRoutes, declaredProps) : undefined;
					if (segs && route) {
						for (const s of segs) {
							if (s.kind === 'param') {
								for (const c of s.calls) safeCalls.add(c);
								if (declaredProps.has(s.argRoot)) usedProps.add(s.argRoot);
							}
						}
						matched.set(el, route);
					}
				}
			}
			collectDynamicInFragment(el.fragment, plannedRoutes, declaredProps, allowedRoots, safeCalls, usedProps, matched);
			continue;
		}
		for (const key of ['body', 'consequent', 'alternate', 'fallback', 'fragment']) {
			const sub = node[key] as AST.Fragment | undefined;
			if (sub && typeof sub === 'object' && Array.isArray((sub as { nodes?: unknown }).nodes)) {
				collectDynamicInFragment(sub, plannedRoutes, declaredProps, allowedRoots, safeCalls, usedProps, matched);
			}
		}
	}
}

/**
 * Match `<a href={...}>` expressions constructed from fixed segments of a planned parameterized
 * route with each `:param` filled by `encodeURIComponent(<allowed id/slug expression>)`.
 */
export function plannedDynamicRouteLinks(
	fragment: AST.Fragment,
	plannedRoutes: ReadonlySet<string>,
	declaredProps: ReadonlySet<string>,
	safeCalls: Set<object>,
	usedProps: Set<string> = new Set()
): Map<object, string> {
	const matched = new Map<object, string>();
	const paramRoutes = new Set([...plannedRoutes].filter((r) => r.includes('/:')));
	if (!paramRoutes.size) return matched;
	collectDynamicInFragment(fragment, paramRoutes, declaredProps, declaredProps, safeCalls, usedProps, matched);
	return matched;
}

export { dynamicRouteExamplesForComponent, formatDynamicRouteExample } from './uiWiringDynamicRouteFormat';
