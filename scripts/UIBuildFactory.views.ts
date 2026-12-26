import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { viewPlugin } from '../packages/engine/src/lib/development-tooling/compiler';
import { compose } from '../packages/engine/src/lib/development-tooling/compose';
import {
	checkBindings,
	checkViewPermissions,
	viewsWithResources,
	viewComponents
} from '../packages/engine/src/lib/development-tooling/pageViews';
import { designCatalog } from './DesignFactory.component';

export function projectViews(root: string) {
	const read = (file: string) =>
		JSON.parse(readFileSync(join(root, 'designs', file + '.json'), 'utf8'));
	const resources = existsSync(join(root, 'designs', 'database.json'))
		? read('database').resources
		: undefined;
	const catalog = viewsWithResources(resources).parse(read('page-views'));
	const { pages: policies, roles } = read('page-access');
	const { pages, operations, execution } = read('page-operations');
	function operation(name: string, method: string) {
		const op = operations[name];
		if (!op || op.method !== method || op.path.includes(':'))
			throw Error('Expected fixed ' + method + ' operation ' + name);
	}
	const names = new Set(Object.values<{ name: string }>(pages).map((p) => p.name));
	for (const [id, plan] of [
		...Object.entries(catalog.pages),
		...Object.entries(catalog.bindings)
	]) {
		const standalone = Object.hasOwn(catalog.pages, id);
		if (
			standalone === Object.hasOwn(pages, id) ||
			!Object.hasOwn(policies, id) ||
			(standalone && Object.hasOwn(catalog.bindings, id))
		)
			throw Error('Invalid page registration ' + id);
		checkBindings(plan, policies[id]);
		if (standalone)
			checkViewPermissions(catalog.pages[id]!, roles, execution.publicReads?.[id] ?? []);
		for (const action of Object.values(plan.actions))
			if ('operation' in action) operation(action.operation, 'POST');
		for (const query of Object.values(plan.queries)) {
			operation(query.operation, 'GET');
			for (const write of Object.values(query.write ?? {})) operation(write, 'POST');
		}
	}
	for (const plan of Object.values(catalog.pages)) {
		if (names.has(plan.name)) throw Error('Duplicate page name ' + plan.name);
		names.add(plan.name);
	}
	return catalog;
}

export function generateViews(root: string) {
	const { pages } = projectViews(root);
	const { catalog } = designCatalog(root);
	return Object.entries(pages).map(([id, plan]) => {
		const parts = viewComponents(plan).map((name) => {
			const part = catalog.find(name);
			if (part.unsupported) throw Error(name + ': ' + part.unsupported);
			return [name, { ...part, source: '$reports/components/' + part.source }] as const;
		});
		return {
			id,
			plan,
			components: parts.map(([name, part]) => ({
				name,
				file: 'packages/reports/src/components/' + part.source.slice('$reports/components/'.length)
			})),
			source: compose(Object.fromEntries(parts), plan.layout)
		};
	});
}

export function pageViewsPlugin(root: string) {
	const inputs = ['page-views', 'database', 'page-access', 'page-operations', 'components'].map(
		(file) => join(root, 'designs', file + '.json')
	);
	return viewPlugin(join(root, 'packages/hub/src'), inputs, () => generateViews(root));
}
