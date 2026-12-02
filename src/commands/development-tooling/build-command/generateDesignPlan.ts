// @harness-uid u_kw7hf3onif
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { toKebabCase } from '../../../helpers/strings/case';
import { designPlanCatalog } from './designPlanCatalog';
import { findPlanArtboard, inspectPlanBoard } from './designPlanArtboard';
import { planProposal, proposeDesignPlan } from './designPlanProposal';
import { renderPlan } from './planBuild';
import type { buildPlanDetails } from './buildPlanDetails';

type Details = NonNullable<Awaited<ReturnType<typeof buildPlanDetails>>>;
type Proposal = z.infer<typeof planProposal>;
type Catalog = Awaited<ReturnType<typeof designPlanCatalog>>;

export async function generateDesignPlan(
	name: string,
	root: string,
	base: CommitTreeAdapter,
	budget: number
) {
	const board = await findPlanArtboard(base, name);
	if (!board) throw new ExpectedCliError('No matching committed design artboard for ' + name);
	const catalog = await designPlanCatalog(root, name, base);
	const temp = await mkdtemp(join(tmpdir(), 'harness-plan-model-'));
	try {
		return await inspectPlanBoard(root, board.html, async (page, nodes) => {
			const { proposal, measurement } = await proposeDesignPlan(name, nodes, catalog, temp, budget);
			const folder = join('output/build-plans', toKebabCase(name));
			await mkdir(join(root, folder), { recursive: true });
			const run = await mkdtemp(join(root, folder, 'run-'));
			await writeFile(
				join(run, 'proposal.json'),
				JSON.stringify({ proposal, measurement }, null, 2)
			);
			const bindings = bindParts(proposal, catalog, nodes.length);
			const cropRecords = [];
			for (const [i, p] of proposal.parts.entries()) {
				const id = bindings.ids[i],
					image = bindings.parts[id].image;
				const selector = '[data-harness-plan-node="' + p.node + '"]';
				const bytes = await page.locator(selector).screenshot({ path: join(run, image) });
				cropRecords.push({
					id,
					image,
					selector,
					element: nodes[p.node],
					sha256: createHash('sha256').update(bytes).digest('hex')
				});
			}
			const data = bindData(proposal, catalog);
			const info = {
				folder: relative(root, run),
				artboard: board.path,
				sourceRevision: catalog.tree.revision,
				designRevision: base.revision,
				parts: bindings.parts,
				data,
				visiblePictures: new Set(Object.values(bindings.parts).map((p) => p.image)),
				imageBase: run
			};
			const plan = renderPlan({
				kind: 'page',
				name,
				base: base.revision,
				source: catalog.tree.revision,
				target: catalog.target,
				entries: catalog.entries,
				scope: new Set(bindings.ids),
				declared: bindings.ids.filter((_, i) => proposal.parts[i].status !== 'reuse'),
				approvedInput: false,
				details: info
			});
			const result = {
				...plan,
				costUsd: measurement.costUsd,
				generation: { ...measurement, artboard: board.path, artboardBlob: board.blob },
				imageBase: run
			};
			await writeFile(
				join(run, 'run.json'),
				JSON.stringify({ result, proposal, crops: cropRecords }, null, 2) + '\n'
			);
			return result;
		});
	} finally {
		await rm(temp, { recursive: true, force: true });
	}
}

function bindParts(proposal: Proposal, catalog: Catalog, count: number) {
	const parts: Details['parts'] = {};
	const ids = proposal.parts.map((p, i) => {
		if (p.node < 0 || p.node >= count)
			throw new ExpectedCliError('Unknown visible design node ' + p.node);
		const existing = /^\d+$/.test(p.existing) ? catalog.visible[Number(p.existing)] : undefined;
		if (p.existing && !existing)
			throw new ExpectedCliError('Unknown existing component ' + p.existing);
		const id = i === 0 ? catalog.target : (existing?.id ?? 'component.' + toKebabCase(p.name));
		if (
			i === 0 &&
			(p.role !== 'page' || p.node !== 0 || (existing && existing.id !== catalog.target))
		)
			throw new ExpectedCliError('Root does not match the requested page.');
		return id;
	});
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
			pattern: p.role === 'page' ? undefined : p.role === 'section' ? 'section' : 'control',
			change: p.status === 'reuse' ? undefined : p.change,
			uses: p.uses.map((n) => {
				const id = names.get(n);
				if (!id) throw new ExpectedCliError('Unknown component use: ' + n);
				return id;
			})
		};
	}
	const reachable = new Set([ids[0]]);
	for (const id of reachable) for (const child of parts[id].uses) reachable.add(child);
	if (reachable.size !== ids.length)
		throw new ExpectedCliError('Unconnected components in model proposal.');
	return { ids, parts };
}

function bindData(proposal: Proposal, catalog: Catalog) {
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
					proposal.data.find((row) => catalog.data[Number(row.unit)]?.id === owner.id)?.name) ||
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
