import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

const SELECTABLE_ROLES = new Set(['radio', 'checkbox', 'tab', 'option']);
const INTERACTIVE_REACH_STATE_RE = /^(?:selected|confirming|sending|sent|failed|typing)$/i;
const INTERACTIVE_HANDLERS = new Set(['onclick', 'onkeydown', 'onchange', 'onpointerdown']);
const NON_OBJECT_TYPES = new Set([
	'string', 'number', 'boolean', 'unknown', 'any', 'void', 'never',
	'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'FocusEvent', 'InputEvent', 'SubmitEvent'
]);

function walkAst(value: unknown, fn: (node: Record<string, unknown>) => void): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walkAst(item, fn);
		return;
	}
	const node = value as Record<string, unknown>;
	fn(node);
	for (const [k, item] of Object.entries(node)) {
		if (k !== 'loc' && k !== 'metadata' && k !== 'parent') walkAst(item, fn);
	}
}

function literalAttr(attr: AST.Attribute | undefined): string | undefined {
	if (!attr || attr.value === true || !Array.isArray(attr.value)) return undefined;
	if (!attr.value.every((v) => v.type === 'Text')) return undefined;
	return attr.value.map((v) => (v as AST.Text).data).join('').trim();
}

function isObjectPayloadType(typeNode: ts.TypeNode | undefined): boolean {
	if (!typeNode) return false;
	if (ts.isTypeLiteralNode(typeNode)) return true;
	if (ts.isParenthesizedTypeNode(typeNode)) return isObjectPayloadType(typeNode.type);
	if (ts.isUnionTypeNode(typeNode)) return typeNode.types.some((t) => isObjectPayloadType(t));
	if (ts.isTypeReferenceNode(typeNode)) {
		const name = ts.isIdentifier(typeNode.typeName) ? typeNode.typeName.text : '';
		if (name === 'Record') return true;
		if (name && !NON_OBJECT_TYPES.has(name) && !/Event$/i.test(name)) return true;
	}
	return false;
}

function findPayloadActionProps(source: string): Set<string> {
	const out = new Set<string>();
	const scriptMatch = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i.exec(source);
	if (!scriptMatch) return out;
	const sf = ts.createSourceFile('component.ts', scriptMatch[1], ts.ScriptTarget.Latest, true);
	const visit = (node: ts.Node) => {
		if (ts.isPropertySignature(node) && node.name && node.type) {
			const propName = ts.isIdentifier(node.name) ? node.name.text : '';
			const unwrapped = ts.isParenthesizedTypeNode(node.type) ? node.type.type : node.type;
			const fnType = ts.isFunctionTypeNode(unwrapped)
				? unwrapped
				: ts.isUnionTypeNode(unwrapped)
					? unwrapped.types.find((t): t is ts.FunctionTypeNode => ts.isFunctionTypeNode(t))
					: undefined;
			if (propName && fnType && fnType.parameters.length >= 1) {
				const firstParam = fnType.parameters[0];
				if (isObjectPayloadType(firstParam.type)) {
					out.add(propName);
				}
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return out;
}

function planPayloadActions(plan: z.infer<typeof wiring>): Set<string> {
	const out = new Set<string>();
	for (const s of plan.states ?? []) {
		if ('notApplicable' in s || !('reach' in s) || !s.reach) continue;
		const r = s.reach as { action?: { prop?: string }; expectedPayloadKeys?: string[] };
		if (r.action?.prop && Array.isArray(r.expectedPayloadKeys) && r.expectedPayloadKeys.length > 0) {
			out.add(r.action.prop);
		}
	}
	return out;
}

function findZeroArgActionProps(source: string): Set<string> {
	const out = new Set<string>();
	const scriptMatch = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i.exec(source);
	if (!scriptMatch) return out;
	const sf = ts.createSourceFile('component.ts', scriptMatch[1], ts.ScriptTarget.Latest, true);
	const visit = (node: ts.Node) => {
		if (ts.isPropertySignature(node) && node.name && node.type) {
			const propName = ts.isIdentifier(node.name) ? node.name.text : '';
			const unwrapped = ts.isParenthesizedTypeNode(node.type) ? node.type.type : node.type;
			const fnType = ts.isFunctionTypeNode(unwrapped)
				? unwrapped
				: ts.isUnionTypeNode(unwrapped)
					? unwrapped.types.find((t): t is ts.FunctionTypeNode => ts.isFunctionTypeNode(t))
					: undefined;
			if (propName && fnType && fnType.parameters.length === 0) {
				out.add(propName);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return out;
}

function checkFileHollowForm(
	path: string,
	content: string,
	extraPayloadActions: ReadonlySet<string>,
	issues: string[]
): void {
	let doc: ReturnType<typeof parse>;
	try {
		doc = parse(content, { modern: true });
	} catch {
		return;
	}
	const zeroArgActions = findZeroArgActionProps(content);
	const payloadActions = new Set([
		...findPayloadActionProps(content),
		...[...extraPayloadActions].filter((p) => !zeroArgActions.has(p))
	]);
	const reported = new Set<string>();

	walkAst(doc.fragment, (node) => {
		if (node.type !== 'RegularElement') return;
		const el = node as unknown as AST.RegularElement;
		const attrs = el.attributes.filter((a): a is AST.Attribute => a.type === 'Attribute');

		// 1. Refuse onclick={action} when action's TypeScript signature expects a payload object
		if (payloadActions.size > 0) {
			const onClick = attrs.find((a) => a.name === 'onclick');
			if (onClick && !Array.isArray(onClick.value) && onClick.value !== true) {
				const expr = onClick.value.expression as unknown as Record<string, unknown>;
				if (expr?.type === 'Identifier' && typeof expr.name === 'string' && payloadActions.has(expr.name)) {
					const msg = `${path} — Button wires onclick={${expr.name}} directly, which passes a DOM MouseEvent instead of the required payload object; wrap it in an arrow passing the typed payload (e.g. onclick={() => ${expr.name}({ ... })}).`;
					if (!reported.has(msg)) {
						reported.add(msg);
						issues.push(msg);
					}
				}
			}
		}

		// 2. Refuse role="radio"|"checkbox"|"tab"|"option" with constant aria-checked/aria-selected or no handler
		const role = literalAttr(attrs.find((a) => a.name === 'role'))?.toLowerCase();
		if (role && SELECTABLE_ROLES.has(role)) {
			for (const ariaName of ['aria-checked', 'aria-selected'] as const) {
				const ariaAttr = attrs.find((a) => a.name === ariaName);
				const val = literalAttr(ariaAttr);
				if (val === 'true' || val === 'false') {
					const msg = `${path} — Element with role="${role}" hardcodes constant ${ariaName}="${val}"; bind ${ariaName} dynamically to selection state (e.g. ${ariaName}={selected === i}).`;
					if (!reported.has(msg)) {
						reported.add(msg);
						issues.push(msg);
					}
				}
			}
			const tag = el.name.toLowerCase();
			if (tag !== 'input' && tag !== 'option') {
				const hasHandler = attrs.some((a) => INTERACTIVE_HANDLERS.has(a.name.toLowerCase()));
				if (!hasHandler) {
					const msg = `${path} — Element with role="${role}" has no interactive handler (onclick/onkeydown); wire a handler that updates selection state on click.`;
					if (!reported.has(msg)) {
						reported.add(msg);
						issues.push(msg);
					}
				}
			}
		}
	});
}

/**
 * Refuse hollow interactive forms in code-part:
 * (1) onclick={action} when action expects a payload object;
 * (2) role=radio/checkbox/tab/option with constant aria-checked/aria-selected or without a handler;
 * (3) plan with interactive reach states (selected/confirming/sending/sent/failed/typing) whose bundle has no $state.
 */
function checkUnreachablePageSelection(
	files: readonly { path: string; content: string }[],
	issues: string[]
): void {
	const pages = files.filter((f) => f.path.includes('/pages/') || /Page\.svelte$/i.test(f.path));
	const children = files.filter((f) => !f.path.includes('/pages/') && !/Page\.svelte$/i.test(f.path));
	if (!pages.length || !children.length) return;
	for (const page of pages) {
		const script = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i.exec(page.content)?.[1] ?? '';
		const m = /\blet\s+(selected[A-Za-z0-9_]*)\s*=\s*\$state(?:<[^>]+>)?\(\s*null\s*\)/.exec(script);
		if (!m) continue;
		const varName = m[1];
		const withoutDecl = page.content
			.replace(new RegExp(`\\blet\\s+${varName}\\s*=\\s*\\$state(?:<[^>]+>)?\\([^)]*\\)`), '')
			.replace(new RegExp(`\\b${varName}\\s*=\\s*null\\b`, 'g'), '');
		if (new RegExp(`\\b${varName}\\s*=(?!=)`).test(withoutDecl)) continue;
		const childHasOwn = children.some((c) => {
			const cs = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i.exec(c.content)?.[1] ?? '';
			return new RegExp(`\\blet\\s+selected[A-Za-z0-9_]*\\s*=\\s*\\$state\\b`).test(cs);
		});
		if (childHasOwn) {
			issues.push(
				`${page.path} — Page declares "${varName} = $state(null)" and never updates it because the child component keeps its own separate selection state (Submit stays disabled forever); pass {${varName}} and an onSelect callback from the page to the child component.`
			);
		}
	}
}

function checkDesignDecorationAndPreviewImg(
	files: readonly { path: string; content: string }[],
	plan: z.infer<typeof wiring>,
	issues: string[]
): void {
	const hasCaptureOrCrop = (plan.bindings ?? []).some(
		(b) => b.kind === 'action' && (b.prop === 'capturePage' || b.prop === 'cropScreenshot')
	);
	for (const { path, content } of files) {
		const template = content
			.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi, '')
			.replace(/<style(?:\s[^>]*)?>[\s\S]*?<\/style>/gi, '');
		if (/Shell top bar/i.test(template) || /\bclass\s*=\s*["'][^"']*\bmock-(?:nav|card|line|card2|card3)\b/i.test(template)) {
			issues.push(
				`${path} — Contains design-sheet preview decoration ("Shell top bar" or .mock-nav/.mock-card/.mock-line); omit sheet framing and render the real <img src={previewScreenshot ?? screenshot}> inside .shot instead.`
			);
		}
		if (hasCaptureOrCrop && /\bclass\s*=\s*["'][^"']*\bshot\b/i.test(template) && !/<img\b/i.test(template)) {
			issues.push(
				`${path} — Screenshot preview .shot has no <img> element; render <img src={previewScreenshot ?? screenshot} alt="Captured page screenshot" /> inside .shot instead of drawn placeholder boxes.`
			);
		}
	}
}

export function checkHollowFormBundle(
	files: readonly { path: string; content: string }[],
	plan: z.infer<typeof wiring>
): string[] {
	const issues: string[] = [];
	const extraPayloadActions = planPayloadActions(plan);
	for (const file of files) {
		checkFileHollowForm(file.path, file.content, extraPayloadActions, issues);
	}
	checkUnreachablePageSelection(files, issues);
	checkDesignDecorationAndPreviewImg(files, plan, issues);
	const reachStates = (plan.states ?? [])
		.filter(
			(s) =>
				!('notApplicable' in s) &&
				'reach' in s &&
				s.reach !== undefined &&
				INTERACTIVE_REACH_STATE_RE.test(s.name)
		)
		.map((s) => s.name);
	if (reachStates.length > 0) {
		const hasAnyState = files.some((f) => {
			const script = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i.exec(f.content)?.[1] ?? '';
			return /\$state\s*(?:<[^>]+>)?\s*\(/.test(script);
		});
		if (!hasAnyState) {
			issues.push(
				`Plan defines interactive reach states (${reachStates.join(', ')}), but no generated component declares $state(...); add local $state(...) in <script> to drive selection, confirmation, sending, sent, and error states.`
			);
		}
	}
	return issues;
}
