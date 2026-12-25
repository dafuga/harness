// @harness-uid u_pyhwbp2ort
import { z } from 'zod';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { hash } from './DesignFactory.hubCatalog';
import { spec } from './DesignFactory.hubModel';
import { renderHub } from './DesignFactory.hubRender';
import { outputFor } from './DesignFactory.layout';
import pageRules from '../designs/page-access.json';
import { fixture } from './DesignFactory.hubBindings';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2));
export function hubPlan(name: string) {
	const { info, schema, key } = spec(name);
	const policy = pageRules.pages[info.id as keyof typeof pageRules.pages];
	assert(policy, 'Missing data policy for ' + info.id);
	const recipe = read('designs/engine-pages/' + info.id + '.json');
	assert.equal(recipe.key, key, 'Reference changed');
	assert.deepEqual(recipe.references, info.references);
	const design = schema.parse(recipe.design);
	const bindings = design.sections.flatMap((group, section) =>
		group.items.map((item, row) => {
			const effect =
				group.component === 'ListRow' && ['On', 'Off'].includes(item.value) ? 'toggle' : 'preview';
			return {
				id: section + '-' + row,
				section,
				row,
				component: group.component,
				buttons: item.actions,
				effect,
				write: effect === 'toggle' ? 'sections.' + section + '.items.' + row + '.value' : 'selected'
			};
		})
	);
	const actions = Object.fromEntries(bindings.map((binding) => [binding.id, binding]));
	const scope = { owner: 'designer', source: 'design', workspace: info.id };
	const label = z.string().min(1).max(140);
	const frame =
		z
			.strictObject({
				title: label,
				project: label,
				revision: label,
				status: label,
				review: label,
				caption: label,
				comments: z.number().int().nonnegative(),
				environment: label.optional(),
				version: label.optional()
			})
			.optional()
			.parse(recipe.frame) ?? null;
	const rows = { scope, page: info.id, layout: info.layout, actions, design, frame };
	const sources = [
		'title',
		'summary',
		'tabs',
		'sections[].heading',
		'sections[].component',
		...['title', 'detail', 'meta', 'status', 'value', 'actions'].map(
			(k) => 'sections[].items[].' + k
		)
	];
	if (frame) sources.push(...Object.keys(frame).map((key) => 'frame.' + key));
	const rules = [
		...new Set([
			'selected',
			...(design.tabs.length ? ['filter'] : []),
			...bindings.map((b) => b.write)
		])
	];
	return {
		page: info.name,
		version: 1,
		model: recipe.model,
		signature: hash(
			JSON.stringify(rows) + fixture + readFileSync('scripts/DesignFactory.hubRender.ts', 'utf8')
		),
		references: info.references,
		data: {
			source: 'mock',
			endpoint: '/api/hub-home',
			query: { page: info.id },
			workspace: { ...policy, session: 'server', userPolicy: 'designs/page-access.json' },
			outbound: [],
			read: sources,
			permissions: { designer: { read: sources, write: rules } },
			default: 'deny'
		},
		factories: { candidates: { client: info.client, server: info.server }, enabled: [] },
		rows,
		checks: {
			items: design.sections.every((s) => s.component === 'TaskCard')
				? design.sections[0]!.items.length
				: bindings.length,
			toggle: bindings.find((b) => b.effect === 'toggle')?.id ?? null,
			filters: design.sections.every((s) => s.component === 'TaskCard')
				? design.sections.map((g) => ({ title: g.heading, count: g.items.length }))
				: [],
			open: bindings[0]!.id,
			expected: design.sections[0]!.items[0]!.title,
			viewports: ['desktop', 'phone']
		}
	};
}
export async function hubWorkflow(stage: string, name: string) {
	const out = outputFor(name);
	const plan = hubPlan(name);
	const file = out + '/page.plan.json',
		built = out + '/built.html';
	const receipt = out + '/built.plan.json';
	const design = read(out + '/recipe.json');
	assert.deepEqual(design.frame ?? null, plan.rows.frame, 'Recompose after changing the layout');
	assert.deepEqual(design.design, plan.rows.design, 'Recompose after changing a design');
	if (stage === 'plan') {
		save(file, plan);
		return {
			stage,
			page: name,
			file,
			actions: plan.checks.items,
			source: 'mock',
			endpoint: plan.data.endpoint,
			query: plan.data.query,
			workspace: plan.data.workspace,
			outbound: []
		};
	}
	assert.deepEqual(read(file), plan, 'Replan after changing a design');
	if (stage === 'build') {
		const html = readFileSync(out + '/design.html');
		assert.equal(hash(html), read(out + '/design.digest.json').hash, 'Stale design');
		assert.equal(
			plan.signature,
			read(out + '/design.digest.json').signature,
			'Recompose after changing the renderer'
		);
		writeFileSync(built, html);
		save(receipt, { ...plan, html: hash(html) });
		return { stage, page: name, file: built };
	}
	assert.equal(stage, 'test');
	assert.deepEqual(read(receipt), { ...plan, html: hash(readFileSync(built)) }, 'Stale build');
	const { testHub } = await import('./TestFactory.hubTest');
	return testHub(out, plan);
}
export async function preview(name: string) {
	const out = outputFor(name);
	const plan = hubPlan(name);
	await renderHub(out, plan.rows);
	const path = out + '/design.html';
	save(out + '/design.digest.json', { hash: hash(readFileSync(path)), signature: plan.signature });
	return path;
}
