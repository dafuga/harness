import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { compose } from '../packages/engine/src/lib/development-tooling/compose';
import {
	checkBindings,
	viewCatalog,
	viewComponents
} from '../packages/engine/src/lib/development-tooling/pageViews';
import { designCatalog } from './DesignFactory.component';

export function projectViews(root: string) {
	const read = (file: string) =>
		JSON.parse(readFileSync(join(root, 'designs', file + '.json'), 'utf8'));
	const catalog = viewCatalog.parse(read('page-views'));
	const policies = read('page-access').pages;
	const { pages, operations } = read('page-operations');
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
		for (const action of Object.values(plan.actions)) {
			if ('operation' in action && operations[action.operation]?.method !== 'POST')
				throw Error('Expected POST operation ' + action.operation);
		}
		for (const query of Object.values(plan.queries))
			if (operations[query.operation]?.method !== 'GET')
				throw Error('Expected GET operation ' + query.operation);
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

// Give Vite the same Svelte sources for both targets. No generated files in the checkout.
export function pageViewsPlugin(root: string) {
	const entry = 'virtual:harness-views';
	const files = new Map<string, string>();
	return {
		name: 'harness-page-views',
		enforce: 'pre' as const,
		resolveId(id: string) {
			if (id === entry) return '\0' + entry;
			if (files.has(id)) return id;
		},
		load(this: { addWatchFile(file: string): void }, id: string) {
			if (id !== '\0' + entry) return files.get(id);
			for (const file of ['page-views', 'page-access', 'page-operations', 'components'])
				this.addWatchFile(join(root, 'designs', file + '.json'));
			const views = generateViews(root);
			const imports = views.map(({ id, source }, i) => {
				const path = join(root, 'packages/hub/src', 'HarnessView_' + id + '.svelte');
				files.set(path, source);
				return 'import View' + i + ' from ' + JSON.stringify(path) + ';';
			});
			return (
				imports.join('\n') +
				'\nexport default {' +
				views.map(({ id }, i) => JSON.stringify(id) + ':View' + i).join(',') +
				'};'
			);
		}
	};
}
