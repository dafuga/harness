import { parse, type AST } from 'svelte/compiler';
import { attrLiteral, walkAst } from './uiWiringShellFieldLiterals';

type ViewportSpec = { name: 'desktop' | 'tablet' | 'phone'; width: number };
const VIEWPORTS: readonly ViewportSpec[] = [
	{ name: 'desktop', width: 1440 },
	{ name: 'tablet', width: 768 },
	{ name: 'phone', width: 390 }
];

type CssDisplayRule = {
	selectorText: string;
	id?: string;
	classes: string[];
	tag?: string;
	minWidth?: number;
	maxWidth?: number;
	hidden: boolean;
};

type InventoryEntry = { kind: string; selector: string; label: string };

function parseMediaBounds(preludeText: string): { minWidth?: number; maxWidth?: number } {
	const minM = /min-width\s*:\s*(\d+)px/i.exec(preludeText);
	const maxM = /max-width\s*:\s*(\d+)px/i.exec(preludeText);
	return {
		...(minM ? { minWidth: Number(minM[1]) } : {}),
		...(maxM ? { maxWidth: Number(maxM[1]) } : {})
	};
}

function collectDisplayRules(cssAst: unknown, bounds: { minWidth?: number; maxWidth?: number }, out: CssDisplayRule[]): void {
	if (!cssAst || typeof cssAst !== 'object') return;
	const node = cssAst as Record<string, unknown>;
	if (node.type === 'Atrule' && node.name === 'media') {
		const nextBounds = parseMediaBounds(String(node.prelude ?? ''));
		const merged = {
			minWidth: nextBounds.minWidth ?? bounds.minWidth,
			maxWidth: nextBounds.maxWidth ?? bounds.maxWidth
		};
		const block = node.block as { children?: unknown[] } | undefined;
		for (const child of block?.children ?? []) collectDisplayRules(child, merged, out);
		return;
	}
	if (node.type === 'Rule') {
		const block = node.block as { children?: Array<Record<string, unknown>> } | undefined;
		let displayVal: string | undefined;
		let visibilityVal: string | undefined;
		for (const d of block?.children ?? []) {
			if (d.type !== 'Declaration' || typeof d.property !== 'string' || typeof d.value !== 'string') continue;
			const p = d.property.toLowerCase();
			if (p === 'display') displayVal = d.value.trim().toLowerCase();
			if (p === 'visibility') visibilityVal = d.value.trim().toLowerCase();
		}
		if (displayVal !== undefined || visibilityVal !== undefined) {
			const hidden = displayVal === 'none' || visibilityVal === 'hidden';
			const selList = (node.prelude as { children?: Array<Record<string, unknown>> } | undefined)?.children ?? [];
			for (const complex of selList) {
				const rels = (complex.children as Array<Record<string, unknown>> | undefined) ?? [];
				const tail = rels[rels.length - 1];
				if (!tail) continue;
				let id: string | undefined;
				let tag: string | undefined;
				const classes: string[] = [];
				const parts: string[] = [];
				walkAst(tail, (s) => {
					if (s.type === 'IdSelector' && typeof s.name === 'string') {
						id = s.name;
						parts.push('#' + s.name);
					} else if (s.type === 'ClassSelector' && typeof s.name === 'string') {
						classes.push(s.name);
						parts.push('.' + s.name);
					} else if (s.type === 'TypeSelector' && typeof s.name === 'string') {
						tag = s.name.toLowerCase();
						parts.push(tag);
					}
				});
				if (id || classes.length || tag) {
					out.push({ selectorText: parts.join(''), id, classes, tag, ...bounds, hidden });
				}
			}
		}
		return;
	}
	for (const key of ['children', 'block']) {
		const sub = node[key];
		if (Array.isArray(sub)) for (const item of sub) collectDisplayRules(item, bounds, out);
		else if (sub && typeof sub === 'object') collectDisplayRules(sub, bounds, out);
	}
}

function elementMatchesRule(el: AST.RegularElement, rule: CssDisplayRule): boolean {
	if (rule.tag && el.name.toLowerCase() !== rule.tag) return false;
	if (rule.id && attrLiteral(el, 'id') !== rule.id) return false;
	if (rule.classes.length) {
		const cls = new Set(attrLiteral(el, 'class').split(/\s+/).filter(Boolean));
		if (rule.classes.some((c) => !cls.has(c))) return false;
	}
	return true;
}

function hidingSelectorAtWidth(
	el: AST.RegularElement,
	rules: readonly CssDisplayRule[],
	width: number
): string | undefined {
	let hiddenBy: string | undefined;
	for (const r of rules) {
		if (r.minWidth !== undefined && width < r.minWidth) continue;
		if (r.maxWidth !== undefined && width > r.maxWidth) continue;
		if (!elementMatchesRule(el, r)) continue;
		hiddenBy = r.hidden ? r.selectorText : undefined;
	}
	return hiddenBy;
}

function requiredViewportsForControl(item: InventoryEntry): ViewportSpec[] {
	const text = `${item.label} ${item.selector}`.toLowerCase();
	if (/\(phone\)|phone[- ]only|mobile[- ]only/.test(text)) return VIEWPORTS.filter((v) => v.name === 'phone');
	if (/\(desktop\)|desktop[- ]only/.test(text)) return VIEWPORTS.filter((v) => v.name === 'desktop');
	if (/\(tablet\)|tablet[- ]only/.test(text)) return VIEWPORTS.filter((v) => v.name === 'tablet');
	return [...VIEWPORTS];
}

function matchesInventoryControl(el: AST.RegularElement, item: InventoryEntry): boolean {
	const sel = item.selector.trim();
	const idM = /#([A-Za-z0-9_-]+)/.exec(sel);
	if (idM && attrLiteral(el, 'id') === idM[1]) return true;
	const actionM = /\[data-action=["']([^"']+)["']\]/.exec(sel);
	if (actionM && attrLiteral(el, 'data-action') === actionM[1]) return true;
	return false;
}

function collectElementsWithAncestors(
	fragment: AST.Fragment | undefined,
	ancestors: AST.RegularElement[],
	out: Array<{ el: AST.RegularElement; ancestors: AST.RegularElement[] }>
): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	for (const node of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (node.type === 'RegularElement') {
			const el = node as unknown as AST.RegularElement;
			out.push({ el, ancestors: [...ancestors] });
			collectElementsWithAncestors(el.fragment, [...ancestors, el], out);
		} else {
			for (const key of ['body', 'consequent', 'alternate', 'fallback', 'fragment']) {
				const sub = node[key] as AST.Fragment | undefined;
				if (sub && typeof sub === 'object' && Array.isArray((sub as { nodes?: unknown }).nodes)) {
					collectElementsWithAncestors(sub, ancestors, out);
				}
			}
		}
	}
}

/**
 * Code-part check: every control in the plan's inventory must be visible at desktop (1440),
 * tablet (768), and phone (390) unless the plan explicitly exempts that size.
 */
export function checkInventoryVisibilityAcrossViewports(
	filePath: string,
	source: string,
	inventory: readonly InventoryEntry[] | undefined,
	companionCss?: string
): string[] {
	const controls = (inventory ?? []).filter(
		(item) => (item.kind === 'action' || item.kind === 'route') && /#[A-Za-z0-9_-]+|\[data-action=/.test(item.selector)
	);
	if (!controls.length) return [];

	let doc: ReturnType<typeof parse>;
	try {
		doc = parse(source, { modern: true });
	} catch {
		return [];
	}

	const rules: CssDisplayRule[] = [];
	if (companionCss?.trim()) {
		try {
			const cssDoc = parse(`<style>${companionCss}</style>`, { modern: true });
			collectDisplayRules(cssDoc.css, {}, rules);
		} catch {
			/* ignore malformed companion css */
		}
	}
	collectDisplayRules(doc.css, {}, rules);
	if (!rules.some((r) => r.hidden)) return [];

	const allEls: Array<{ el: AST.RegularElement; ancestors: AST.RegularElement[] }> = [];
	collectElementsWithAncestors(doc.fragment, [], allEls);

	const issues: string[] = [];
	for (const item of controls) {
		const matched = allEls.filter(({ el }) => matchesInventoryControl(el, item));
		if (!matched.length) continue;
		for (const vp of requiredViewportsForControl(item)) {
			let firstBlocker: string | undefined;
			const anyVisible = matched.some(({ el, ancestors }) => {
				for (const node of [...ancestors, el]) {
					const blocker = hidingSelectorAtWidth(node, rules, vp.width);
					if (blocker) {
						firstBlocker ??= blocker;
						return false;
					}
				}
				return true;
			});
			if (!anyVisible) {
				issues.push(
					`${filePath} — Inventory control "${item.label}" (${item.selector}) is hidden at ${vp.name} (${vp.width}px) by "${firstBlocker ?? 'display:none'}" and is not exempted for ${vp.name} in the plan`
				);
			}
		}
	}
	return [...new Set(issues)];
}
