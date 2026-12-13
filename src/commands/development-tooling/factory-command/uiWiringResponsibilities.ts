// @harness-uid u_kw7hf3onif
import { toPascalCase } from '../../../core/case';
import { responsibilitiesSchema, type Responsibilities } from './uiWiringViews.types';

export { responsibilitiesSchema, type Responsibilities };

type BindingLike = {
	kind: 'action' | 'field';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	moduleSha256: string | null;
	definitionSha256: string | null;
};
type ItemLike = { kind: 'action' | 'field'; selector: string; label: string; component?: string };
type StateLike = { name: string; when?: string; shows?: string; notApplicable?: string };

const compName = (p: string) => (p.split('/').pop() ?? p).replace(/\.svelte$/i, '') || p;
const isVerified = (b: BindingLike) => Boolean(b.moduleSha256 && b.definitionSha256);

function buildApprovals(
	page: Responsibilities['page'],
	components: Responsibilities['components'],
	factories: Responsibilities['factories'],
	kind: 'page' | 'component'
): Responsibilities['approvals'] {
	const out: Responsibilities['approvals'] = [];
	if (kind === 'page' && page.approvalRequired)
		out.push({ kind: 'page', target: page.component, status: 'required', reason: 'Page composition, navigation, and child assembly require explicit approval' });
	if (kind === 'component' && !components.length)
		out.push({ kind: 'component', target: page.component, status: 'required', reason: 'Component requires explicit approval before build' });
	for (const c of components)
		if (c.approvalRequired)
			out.push({ kind: 'component', target: c.component, status: 'required', reason: `Component (${c.decision}) requires explicit approval before build` });
	for (const f of factories)
		if (f.approvalRequired)
			out.push({ kind: 'factory', target: f.name, status: 'required', reason: `Factory (${f.status}) requires explicit registration/approval before assembly` });
	return out;
}

function capabilityGroup(
	b: BindingLike,
	kind: 'page' | 'component',
	discoveredFactories?: Set<string>
): { name: string; purpose: string } {
	if (kind === 'component' || isVerified(b) || discoveredFactories?.has(b.factory))
		return { name: b.factory, purpose: `${b.factory} (${b.step})` };
	const base = compName(b.component).replace(/(?:Page|Component|Card|Status|Panel)$/, '') || b.factory;
	if (b.kind === 'field') return { name: `${toPascalCase(base)}ReadFactory`, purpose: `Read ${base} data fields` };
	return { name: `${toPascalCase(b.prop)}ActionFactory`, purpose: `Handle ${b.label}` };
}

function deriveFactories(
	bindings: BindingLike[],
	kind: 'page' | 'component',
	discoveredFactories?: Set<string>
): Responsibilities['factories'] {
	const byGroup = new Map<string, { purpose: string; list: BindingLike[] }>();
	for (const b of bindings) {
		const grp = capabilityGroup(b, kind, discoveredFactories);
		const prev = byGroup.get(grp.name) ?? { purpose: grp.purpose, list: [] };
		prev.list.push(b);
		byGroup.set(grp.name, prev);
	}
	return [...byGroup.entries()].map(([name, { purpose, list }]) => {
		const verified = list.every(isVerified) && list.every((b) => b.factory === name);
		const uses = [...new Set(list.map((b) => compName(b.component)))];
		const byStep = new Map<string, { inputs: Set<string>; outputs: Set<string> }>();
		for (const b of list) {
			const e = byStep.get(b.step) ?? { inputs: new Set(), outputs: new Set() };
			(b.kind === 'action' ? e.inputs : e.outputs).add(b.port);
			byStep.set(b.step, e);
		}
		const steps = [...byStep.entries()].map(([id, p]) => ({ id, role: `${id} step`, inputs: [...p.inputs], outputs: [...p.outputs] }));
		return { name, purpose, status: verified ? 'verified' : 'proposed-missing', multipleUses: uses.length > 1 || steps.length > 1, uses, steps, bindingRefs: list.map((b) => `${b.component}.${b.prop}`), approvalRequired: !verified };
	});
}

function deriveComponents(opts: { bindings: BindingLike[]; states: StateLike[]; reusedPaths: Set<string>; pageComponent: string; kind: 'page' | 'component' }): Responsibilities['components'] {
	const byComp = new Map<string, BindingLike[]>();
	for (const b of opts.bindings) byComp.set(b.component, [...(byComp.get(b.component) ?? []), b]);
	return [...byComp.entries()]
		.filter(([comp]) => opts.kind === 'component' || comp !== opts.pageComponent)
		.map(([comp, list]) => {
			const reused = opts.reusedPaths.has(comp);
			const hasAction = list.some((b) => b.kind === 'action');
			const states = opts.states.filter((s) => 'when' in s && (hasAction || (s.name !== 'disabled' && s.name !== 'pending approval'))).map((s) => s.name);
			return { name: compName(comp), component: comp, decision: reused ? 'reuse' : 'new', ...(reused ? { reusedFrom: comp } : {}), inputs: list.filter((b) => b.kind === 'field').map((b) => b.prop), outputs: list.filter((b) => b.kind === 'action').map((b) => b.prop), uiOnlyControls: [], states, approvalRequired: !reused };
		});
}

function deriveOwnership(items: ItemLike[], bindings: BindingLike[], fallbackPage: string): Responsibilities['ownership'] {
	const boundKeys = new Set(bindings.map((b) => `${b.kind} ${b.selector}`));
	return [
		...bindings.map((b) => ({ selector: b.selector, label: b.label, component: b.component, prop: b.prop, category: isVerified(b) ? ('verified-business' as const) : ('proposed-missing-owner' as const), factory: b.factory, step: b.step, port: b.port, moduleSha256: b.moduleSha256, definitionSha256: b.definitionSha256 })),
		...items.filter((i) => !boundKeys.has(`${i.kind} ${i.selector}`)).map((i) => ({ selector: i.selector, label: i.label, component: i.component ?? fallbackPage, category: 'unresolved' as const, reason: 'Missing verified factory or UI-only ownership declaration' }))
	];
}

export function deriveResponsibilities(params: {
	target: string;
	kind: 'page' | 'component';
	items: ItemLike[];
	bindings: BindingLike[];
	states: StateLike[];
	reusedPaths?: Set<string>;
	pageComponent?: string;
	discoveredFactories?: Set<string>;
}): Responsibilities {
	const { target, kind, items, bindings, states, reusedPaths = new Set() } = params;
	const fallbackPage = params.pageComponent ?? bindings.find((b) => /Page\.svelte$/.test(b.component))?.component ?? bindings[0]?.component ?? `src/${kind === 'page' ? 'pages' : 'components'}/${target.replace(/[^A-Za-z0-9]/g, '') || 'Target'}.svelte`;
	const childComponents = [...new Set(bindings.map((b) => b.component))].filter((c) => c !== fallbackPage);
	const page: Responsibilities['page'] = {
		component: fallbackPage,
		owns: childComponents.length ? ['Page navigation and route selection', 'Page heading and child component assembly'] : ['Component presentation and bound interactions'],
		navigation: bindings.filter((b) => b.component === fallbackPage && b.kind === 'action').map((b) => ({ selector: b.selector, label: b.label, kind: /back/i.test(b.label + ' ' + b.prop) ? 'back' : 'route' })),
		childComponents,
		approvalRequired: kind === 'page'
	};
	const components = deriveComponents({ bindings, states, reusedPaths, pageComponent: fallbackPage, kind });
	const factories = deriveFactories(bindings, kind, params.discoveredFactories);
	return responsibilitiesSchema.parse({ page, components, factories, ownership: deriveOwnership(items, bindings, fallbackPage), approvals: buildApprovals(page, components, factories, kind) });
}

function reconcileRow(row: Responsibilities['ownership'][number], byKey: Map<string, BindingLike>, bySel: Map<string, BindingLike>): Responsibilities['ownership'][number] {
	if (row.category === 'ui-only-formatting' || row.category === 'ui-only-local-control') return row;
	const m = (row.prop ? byKey.get(`${row.selector}::${row.prop}`) : undefined) ?? bySel.get(row.selector);
	if (!m) return { ...row, category: 'unresolved', moduleSha256: null, definitionSha256: null, reason: row.reason ?? 'Unverified or missing binding' };
	return { ...row, factory: m.factory, step: m.step, port: m.port, moduleSha256: m.moduleSha256, definitionSha256: m.definitionSha256, category: isVerified(m) ? 'verified-business' : 'proposed-missing-owner' };
}

function factoryStatus(matched: BindingLike[], name: string): 'verified' | 'proposed-split' | 'proposed-missing' {
	if (matched.length > 0 && matched.every((b) => isVerified(b) && b.factory === name)) return 'verified';
	if (matched.length > 0 && matched.every(isVerified)) return 'proposed-split';
	return 'proposed-missing';
}

function validateFactoryRefs(f: Responsibilities['factories'][number], bindings: BindingLike[], issues?: string[]) {
	const directRefs = new Set(bindings.flatMap((b) => [`${b.component}.${b.prop}`, b.selector]));
	const propCounts = new Map<string, number>();
	for (const b of bindings) propCounts.set(b.prop, (propCounts.get(b.prop) ?? 0) + 1);
	let allResolved = f.bindingRefs.length > 0;
	for (const ref of f.bindingRefs) {
		const count = propCounts.get(ref) ?? 0;
		if (directRefs.has(ref) || count === 1) continue;
		allResolved = false;
		issues?.push(`${count > 1 ? 'Ambiguous' : 'Unresolved'} bindingRef ${ref} in factory ${f.name}`);
	}
	const matched = bindings.filter(
		(b) => f.bindingRefs.includes(`${b.component}.${b.prop}`) || f.bindingRefs.includes(b.selector) || (propCounts.get(b.prop) === 1 && f.bindingRefs.includes(b.prop))
	);
	return { matched, allResolved };
}

function checkComponentGaps(opts: {
	kind: 'page' | 'component';
	pageComp: string;
	childComponents: string[];
	components: Responsibilities['components'];
	bindings: BindingLike[];
	items: ItemLike[];
	issues: string[];
}) {
	const { kind, pageComp, childComponents, components, bindings, items, issues } = opts;
	const compSet = new Set(components.map((c) => c.component));
	if (kind === 'page') {
		for (const comp of new Set(bindings.map((b) => b.component))) {
			if (comp !== pageComp && !childComponents.includes(comp)) issues.push(`Omitted child component ${comp} from page.childComponents`);
		}
	} else if ((bindings.length || items.length) && !components.length) {
		issues.push('Missing component responsibility breakdown entry');
	}
	for (const child of childComponents) if (!compSet.has(child)) issues.push(`Missing component breakdown entry for ${child}`);
}

function checkCoverageGaps(opts: {
	kind: 'page' | 'component';
	pageComp: string;
	childComponents: string[];
	components: Responsibilities['components'];
	factories: Responsibilities['factories'];
	ownership: Responsibilities['ownership'];
	bindings: BindingLike[];
	items: ItemLike[];
	issues?: string[];
}) {
	if (!opts.issues) return;
	checkComponentGaps({ ...opts, issues: opts.issues });
	if (opts.bindings.length && !opts.factories.length) opts.issues.push('Missing capability factory breakdown');
	const ownSels = new Set(opts.ownership.map((o) => o.selector));
	for (const b of opts.bindings) if (!ownSels.has(b.selector)) opts.issues.push(`Missing ownership classification for ${b.selector}`);
}

export function reconcileResponsibilities(params: {
	target: string;
	kind: 'page' | 'component';
	items: ItemLike[];
	bindings: BindingLike[];
	states: StateLike[];
	proposed?: Responsibilities;
	issues?: string[];
}): Responsibilities {
	if (!params.proposed) return deriveResponsibilities(params);
	const byKey = new Map(params.bindings.map((b) => [`${b.selector}::${b.prop}`, b]));
	const bySel = new Map(params.bindings.map((b) => [b.selector, b]));
	const ownership = params.proposed.ownership.map((row) => reconcileRow(row, byKey, bySel));
	const factories = params.proposed.factories.map((f) => {
		const { matched, allResolved } = validateFactoryRefs(f, params.bindings, params.issues);
		const status = allResolved ? factoryStatus(matched, f.name) : ('proposed-missing' as const);
		return { ...f, status, approvalRequired: status !== 'verified' };
	});
	const pageComp = params.proposed.page.component;
	const childComponents = params.proposed.page.childComponents.filter((c) => c !== pageComp);
	const page = { ...params.proposed.page, childComponents, approvalRequired: params.kind === 'page' };
	const components = params.proposed.components.filter((c) => params.kind === 'component' || c.component !== pageComp).map((c) => ({ ...c, approvalRequired: c.decision === 'reuse' ? c.approvalRequired : true }));
	checkCoverageGaps({ kind: params.kind, pageComp, childComponents, components, factories, ownership, bindings: params.bindings, items: params.items, issues: params.issues });
	return responsibilitiesSchema.parse({ page, components, factories, ownership, approvals: buildApprovals(page, components, factories, params.kind) });
}
