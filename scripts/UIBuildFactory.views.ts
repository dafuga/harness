import { basename, join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { viewPlugin } from '../packages/engine/src/lib/development-tooling/compiler';
import { compose } from '../packages/engine/src/lib/development-tooling/compose';
import {
	checkBindings,
	viewComponents,
	viewFiles
} from '../packages/engine/src/lib/development-tooling/pageViews';
import {
	checkWorkspaceView,
	workspaceComponents
} from '../packages/engine/src/lib/development-tooling/checkWorkspaceView';
import { designCatalog } from './DesignFactory.component';

const folder = 'designs/page-views';
export function viewPaths(root: string) {
	return readdirSync(join(root, folder))
		.filter((file) => file.endsWith('.json'))
		.sort()
		.map((file) => folder + '/' + file);
}
const readJson = (root: string, file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));
export function readViews(root: string) {
	return viewFiles(
		Object.fromEntries(
			viewPaths(root).map((file) => [basename(file, '.json'), readJson(root, file)])
		)
	);
}
const moduleRegistry = z.strictObject({
	version: z.literal(1),
	modules: z.record(
		z.string(),
		z.strictObject({
			about: z.string().min(1),
			reads: z.array(z.string()),
			calls: z.array(z.string()),
			needs: z.array(z.string())
		})
	)
});

export function projectViews(root: string) {
	const catalog = readViews(root);
	const policies = readJson(root, 'designs/page-access.json').pages;
	const { pages, operations } = readJson(root, 'designs/page-operations.json');
	const { modules } = moduleRegistry.parse(readJson(root, 'designs/page-modules.json'));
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
		if (standalone === Object.hasOwn(pages, id) || !Object.hasOwn(policies, id))
			throw Error('Invalid page registration ' + id);
		checkBindings(plan, policies[id]);
		for (const action of Object.values(plan.actions))
			if ('operation' in action) operation(action.operation, 'POST');
		for (const query of Object.values(plan.queries)) operation(query.operation, 'GET');
	}
	for (const [id, plan] of Object.entries(catalog.workspace)) {
		if (!Object.hasOwn(policies, id) || pages[id]?.name !== plan.name)
			throw Error('Invalid page registration ' + id);
		const rules = { grants: policies[id], operations, modules, pages: Object.keys(pages) };
		try {
			checkWorkspaceView(plan, rules);
		} catch (error) {
			throw Error(folder + '/' + id + '.json: ' + (error as Error).message, { cause: error });
		}
	}
	for (const plan of Object.values(catalog.pages)) {
		if (names.has(plan.name)) throw Error('Duplicate page name ' + plan.name);
		names.add(plan.name);
	}
	return catalog;
}

export function generateViews(root: string) {
	const views = projectViews(root);
	const { catalog } = designCatalog(root);
	function parts(names: string[]) {
		return names.map((name) => {
			const part = catalog.find(name);
			if (part.unsupported) throw Error(name + ': ' + part.unsupported);
			return [name, { ...part, source: '$reports/components/' + part.source }] as const;
		});
	}
	function view<T>(id: string, plan: T, used: ReturnType<typeof parts>, source: string) {
		const components = used.map(([name, part]) => ({
			name,
			file: 'packages/reports/src/components/' + part.source.slice('$reports/components/'.length)
		}));
		return { id, plan, components, source };
	}
	return [
		...Object.entries(views.pages).map(([id, plan]) => {
			const used = parts(viewComponents(plan));
			return view(id, plan, used, compose(Object.fromEntries(used), plan.layout));
		}),
		...Object.entries(views.workspace).map(([id, plan]) => {
			const used = parts(workspaceComponents(plan));
			const styles = plan.styles.map((file) => '$reports/lib/styles/' + file);
			const options = { rules: true, styles };
			return view(id, plan, used, compose(Object.fromEntries(used), plan.layout, options));
		})
	];
}

export function pageViewsPlugin(root: string) {
	const inputs = [
		...viewPaths(root),
		...['page-access', 'page-operations', 'page-modules', 'components'].map(
			(file) => 'designs/' + file + '.json'
		)
	].map((file) => join(root, file));
	return viewPlugin(join(root, 'packages/hub/src'), inputs, () => generateViews(root));
}
