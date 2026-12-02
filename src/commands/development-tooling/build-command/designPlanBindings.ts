// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { designPlanCatalog } from './designPlanCatalog';
import type { planProposal } from './designPlanProposal';
import { ExpectedCliError } from '../../../core/errors';
import { toKebabCase } from '../../../helpers/strings/case';
import type { buildPlanDetails } from './buildPlanDetails';
type Details = NonNullable<Awaited<ReturnType<typeof buildPlanDetails>>>;
type Proposal = z.infer<typeof planProposal>;
type Catalog = Awaited<ReturnType<typeof designPlanCatalog>>;
const patterns = { page: undefined, section: 'section', shared: 'control' } as const;

export function bindParts(proposal: Proposal, catalog: Catalog, count: number) {
	const parts: Details['parts'] = {};
	const ids = proposal.parts.map((p, i) => componentId(p, i, catalog, count));
	const names = new Map(proposal.parts.map((p, i) => [p.name, ids[i]]));
	if (!ids.length || names.size !== ids.length || new Set(ids).size !== ids.length)
		throw new ExpectedCliError(
			'Empty or duplicated plan component: ' +
				proposal.parts.map((p, i) => p.name + '=' + ids[i]).join(', ')
		);
	for (const [i, p] of proposal.parts.entries()) {
		const present = catalog.entries.some((e) => e.id === ids[i]);
		if (present === (p.status === 'build'))
			throw new ExpectedCliError('Component status contradicts the source catalog: ' + p.name);
		parts[ids[i]] = {
			name: p.name,
			image: i + '-' + toKebabCase(p.name) + '.png',
			pattern: patterns[p.role],
			change: p.status === 'reuse' ? undefined : p.change,
			uses: p.uses.map((n) => {
				const id = names.get(n);
				if (!id) throw new ExpectedCliError('Unknown component use: ' + n);
				return id;
			})
		};
	}
	assertReachable(ids, parts);
	return { ids, parts };
}

export function bindData(proposal: Proposal, catalog: Catalog) {
	const bindings: Details['data'] = {};
	const labels = new Map(proposal.data.map((item) => [item.unit, item]));
	const owners = new Map(
		catalog.entries.flatMap((e) => e.manifest.owns.source.map((path) => [path, e] as const))
	);
	for (const [i, unit] of catalog.data.entries()) {
		const model = labels.get(String(i));
		const paths = unit.manifest.owns.source.flatMap((p) => [...(catalog.imports.get(p) ?? [])]);
		const names = paths.map((path) => {
			const owner = owners.get(path);
			return (
				(owner &&
					proposal.data.find((row) => catalog.data[Number(row.unit)]?.id === owner.id)?.name) ??
				path
					.split('/')
					.at(-1)!
					.replace(/(?:\.svelte)?\.ts$|\.svelte$/, '')
			);
		});
		const registered = catalog.entries.filter(
			(c) => catalog.closure.has(c.id) && c.manifest.dependencies.some((e) => e.unit === unit.id)
		);
		if (!names.length) names.push(...registered.map((c) => c.title));
		bindings[unit.id] = {
			name: model?.name ?? unit.title,
			description: model?.description ?? unit.responsibility,
			usedBy: [...new Set(names)]
		};
	}
	return bindings;
}

function componentId(p: Proposal['parts'][number], i: number, catalog: Catalog, count: number) {
	if (p.node < 0 || p.node >= count)
		throw new ExpectedCliError('Unknown visible design node ' + p.node);
	const existing = /^\d+$/.test(p.existing) ? catalog.visible[Number(p.existing)] : undefined;
	if (p.existing && !existing)
		throw new ExpectedCliError('Unknown existing component ' + p.existing);
	if (i === 0) {
		validateRoot(p, existing?.id, catalog.target);
		return catalog.target;
	}
	return existing?.id ?? 'component.' + toKebabCase(p.name);
}
function validateRoot(p: Proposal['parts'][number], existing: string | undefined, target: string) {
	if (p.role !== 'page' || p.node !== 0 || (existing && existing !== target))
		throw new ExpectedCliError('Root does not match the requested page.');
}

function assertReachable(ids: string[], parts: Details['parts']) {
	const reachable = new Set([ids[0]]);
	for (const id of reachable) for (const child of parts[id].uses) reachable.add(child);
	if (reachable.size !== ids.length)
		throw new ExpectedCliError('Unconnected components in model proposal.');
}
