// @harness-uid u_cp4m8n2k7v
import type { PlanShape } from './uiWiringPinPreflight.types';
import type { NormalizablePlan } from './uiWiringReplayNormalize.types';

const NOUN_KEY_HINTS: Record<string, RegExp> = {
	options: /option/i,
	tiles: /tile|item|browser|row|card/i,
	cards: /card|item|row|task/i,
	choices: /choice|item|option/i,
	pictures: /item|picture|image|photo/i,
	days: /day/i,
	columns: /column/i
};
const BUILDER_JARGON_RE = /\b(?:iso\s+dates?|derived\s+from|fixture\s+props?|ui-local|sample\s+fixture)\b/i;
const FIXED_AGENT_RE = /\bchief\s*of\s*staff\b/i;
const DOCK_OR_CHAT_TARGET_RE = /^(?:HubPagesShell|AgentChat|MessageCard)$/i;

function collectArrays(value: unknown, prefix = '', out: Array<{ key: string; len: number }> = []): Array<{ key: string; len: number }> {
	if (Array.isArray(value)) { out.push({ key: prefix, len: value.length }); return out; }
	if (!value || typeof value !== 'object') return out;
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) collectArrays(v, k, out);
	return out;
}

function extractPromises(text: string): Array<{ count: number; noun: string; phrase: string }> {
	if (/showing\s+\d+\s+of\s+\d+/i.test(text)) return [];
	const out: Array<{ count: number; noun: string; phrase: string }> = [];
	const re = /\b(\d+)\s+(options|tiles|cards|choices|pictures|days|columns)\b|\b(\d+)-day\b/gi;
	for (const m of text.matchAll(re)) {
		const count = Number(m[1] ?? m[3]);
		const noun = (m[2] ?? 'days').toLowerCase();
		if (count >= 2 && count <= 31) out.push({ count, noun, phrase: m[0] });
	}
	return out;
}

function collectTitles(value: unknown, out: string[] = []): string[] {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (k === 'title' && typeof v === 'string') out.push(v);
		else if (v && typeof v === 'object' && !Array.isArray(v)) collectTitles(v, out);
	}
	return out;
}

function collectBuilderJargon(value: unknown, stateName: string, out: string[]): void {
	if (typeof value === 'string') {
		const m = BUILDER_JARGON_RE.exec(value);
		if (m) out.push(`State "${stateName}" sample data contains builder-note jargon "${m[0]}" (use user-facing copy)`);
		return;
	}
	if (Array.isArray(value)) { for (const item of value) collectBuilderJargon(item, stateName, out); return; }
	if (!value || typeof value !== 'object') return;
	for (const v of Object.values(value as Record<string, unknown>)) collectBuilderJargon(v, stateName, out);
}

/** Sync inventory labels and view callouts from plan.bindings (single source of truth). */
export function syncInventoryAndCalloutsFromBindings(plan: NormalizablePlan): boolean {
	const byKey = new Map(plan.bindings.map((b) => [`${b.kind}:${b.selector}`, b]));
	const bySel = new Map(plan.bindings.map((b) => [b.selector, b]));
	let changed = false;
	if (Array.isArray(plan.inventory)) {
		for (const item of plan.inventory) {
			const match = byKey.get(`${item.kind}:${item.selector}`) ?? bySel.get(item.selector);
			if (match && item.label !== match.label) { item.label = match.label; changed = true; }
		}
	}
	const views = (plan as unknown as { views?: Array<{ callouts?: Array<Record<string, unknown>> }> }).views;
	if (Array.isArray(views)) {
		for (const v of views) {
			for (const c of v.callouts ?? []) {
				const sel = typeof c.selector === 'string' ? c.selector : '';
				const kind = typeof c.kind === 'string' ? c.kind : '';
				const match = byKey.get(`${kind}:${sel}`) ?? bySel.get(sel);
				if (!match) continue;
				for (const field of ['label', 'prop', 'step', 'port'] as const) {
					if (c[field] !== match[field]) { c[field] = match[field]; changed = true; }
				}
			}
		}
	}
	return changed;
}

/** Check single-source wiring consistency: no selector mapped to two actions, no inventory/callout action missing from bindings, and no fixed agent names in labels/steps/ports on dock/chat plans. */
export function collectWiringConsistencyIssues(plan: PlanShape): string[] {
	const issues: string[] = [];
	const actionBySel = new Map<string, Set<string>>();
	const bindingProps = new Set(plan.bindings.filter((b) => b.kind === 'action').map((b) => b.prop));
	const bindingActionSels = new Set(plan.bindings.filter((b) => b.kind === 'action').map((b) => b.selector));
	const addActionSel = (sel: string, prop: string) => {
		const s = actionBySel.get(sel) ?? new Set<string>();
		s.add(prop);
		actionBySel.set(sel, s);
	};
	for (const b of plan.bindings) if (b.kind === 'action') addActionSel(b.selector, b.prop);
	const extra = plan as unknown as {
		inventory?: Array<{ kind?: string; selector?: string; label?: string }>;
		views?: Array<{ viewport?: string; callouts?: Array<{ kind?: string; selector?: string; label?: string; prop?: string; step?: string; port?: string }> }>;
	};
	for (const inv of extra.inventory ?? []) {
		if (inv.kind === 'action' && inv.selector && !bindingActionSels.has(inv.selector)) {
			issues.push(`Inventory action "${inv.selector}" (${inv.label ?? ''}) has no matching action prop in bindings`);
		}
	}
	for (const v of extra.views ?? []) {
		for (const c of v.callouts ?? []) {
			if (c.kind === 'action' && c.selector && c.prop) {
				addActionSel(c.selector, c.prop);
				if (!bindingProps.has(c.prop)) issues.push(`View ${v.viewport ?? ''} callout action prop "${c.prop}" on "${c.selector}" does not exist in bindings`);
			}
		}
	}
	for (const [sel, props] of actionBySel) {
		if (props.size > 1) issues.push(`Selector "${sel}" maps to multiple actions: ${[...props].sort().join(', ')}`);
	}
	if (DOCK_OR_CHAT_TARGET_RE.test(plan.target ?? '')) {
		const checkFixed = (where: string, val: unknown) => {
			if (typeof val === 'string' && FIXED_AGENT_RE.test(val)) {
				issues.push(`Fixed agent name "${val}" in ${where} (dock/chat labels, steps, and ports must be agent-agnostic)`);
			}
		};
		for (const b of plan.bindings) {
			checkFixed(`binding ${b.selector} label`, b.label);
			checkFixed(`binding ${b.selector} prop`, b.prop);
			checkFixed(`binding ${b.selector} step`, b.step);
			checkFixed(`binding ${b.selector} port`, b.port);
		}
		for (const inv of extra.inventory ?? []) checkFixed(`inventory ${inv.selector ?? ''} label`, inv.label);
		for (const v of extra.views ?? []) {
			for (const c of v.callouts ?? []) {
				checkFixed(`view ${v.viewport ?? ''} callout ${c.selector ?? ''} label`, c.label);
				checkFixed(`view ${v.viewport ?? ''} callout ${c.selector ?? ''} prop`, c.prop);
				checkFixed(`view ${v.viewport ?? ''} callout ${c.selector ?? ''} step`, c.step);
				checkFixed(`view ${v.viewport ?? ''} callout ${c.selector ?? ''} port`, c.port);
			}
		}
	}
	checkActionButtonFixtureAriaLabel(plan, issues);
	return issues;
}

function checkActionButtonFixtureAriaLabel(plan: PlanShape, issues: string[]): void {
	for (const st of plan.states ?? []) {
		if (!st || st.notApplicable || !st.fixtureProps || typeof st.fixtureProps !== 'object') continue;
		for (const [compPath, props] of Object.entries(st.fixtureProps as Record<string, unknown>)) {
			if (!/\/ActionButton\.svelte$/.test(compPath) || !props || typeof props !== 'object') continue;
			const rec = props as Record<string, unknown>;
			if (typeof rec.label === 'string' && rec.label.trim() && !/\p{L}/u.test(rec.label)) {
				const aria = typeof rec.ariaLabel === 'string' ? rec.ariaLabel.trim() : '';
				if (!aria || !/\p{L}/u.test(aria)) {
					issues.push(`State "${st.name}" sets ActionButton label "${rec.label}" without letters and is missing a readable ariaLabel`);
				}
			}
		}
	}
}

/** Verify that states or fixture titles naming an item count ("3 tiles", "7-day", "3 options") actually supply that many items in fixtureProps, and refuse builder-note jargon in visible sample strings. */
export function collectCountParityIssues(plan: Pick<PlanShape, 'states'>): string[] {
	const issues: string[] = [];
	for (const st of plan.states ?? []) {
		if (st.notApplicable || !st.fixtureProps) continue;
		collectBuilderJargon(st.fixtureProps, st.name, issues);
		const arrays = collectArrays(st.fixtureProps);
		if (arrays.length === 0) continue;
		const texts = [st.when ?? '', st.shows ?? '', ...collectTitles(st.fixtureProps)].join(' | ');
		for (const p of extractPromises(texts)) {
			const hint = NOUN_KEY_HINTS[p.noun];
			const matching = arrays.filter((a) => hint?.test(a.key));
			if (matching.length === 0) continue;
			const best = Math.max(...matching.map((a) => a.len));
			if (best < p.count) issues.push(`State "${st.name}" promises "${p.phrase}" but sample data has only ${best} ${p.noun}`);
		}
	}
	return issues;
}
