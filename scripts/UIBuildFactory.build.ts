// @harness-uid u_korxoejxrp
// bun scripts/UIBuildFactory.build.ts [path to a plan exported from the inspector]
// Consume the reviewed graph without rerunning discovery or substituting a different operation.
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pageChecks } from '../packages/engine/src/lib/development-tooling/pictures';
import { contracts } from '../packages/engine/src/lib/development-tooling/testing';
import { workspaceSpec } from './UIBuildFactory.workspace';
import { wire, initialBindings, dependencies } from './DesignFactory.event';

const out = resolve('.cache/harness/rbscd6');
const read = (name: string) => JSON.parse(readFileSync(out + '/' + name + '.json', 'utf8'));
export function digest(out: string) {
	const hash = createHash('sha256');
	for (const file of ['design.html', 'recipe.json', 'client.css', 'client.js', 'server.cjs'])
		hash.update(readFileSync(out + '/' + file));
	return hash.digest('hex');
}
export function layoutFor(dir: string) {
	const { layout } = JSON.parse(readFileSync(dir + '/layout.json', 'utf8'));
	return {
		name: layout.name,
		definition: 'layouts/' + layout.name.toLowerCase() + '.json',
		config: layout
	};
}
export function pageScenario(items?: { progress?: number }[]) {
	const source = JSON.parse(readFileSync('scripts/pageScenariosSpike.json', 'utf8'));
	if (!items) return pageChecks.parse(source.Plans);
	const counts = { all: items.length, unfinished: items.filter((i) => i.progress !== 100).length };
	const steps = source.list.steps.flatMap(
		({ requiresItems, ...action }: { requiresItems?: boolean; expect?: keyof typeof counts }) => {
			if (requiresItems && !items.length) return [];
			if (action.expect !== undefined) return [{ ...action, expect: counts[action.expect] }];
			return [action];
		}
	);
	return pageChecks.parse({ ...source.list, steps });
}
export function defaultPlan() {
	return {
		version: 1,
		page: 'Plans',
		pageChecks: pageScenario(),
		design: digest(out),
		layout: layoutFor(out),
		factoryDefinition: null,
		workspace: workspaceSpec(),
		factoryTests: contracts.parse(
			JSON.parse(readFileSync('scripts/factoryContractsSpike.json', 'utf8'))
		),
		data: read('page-data'),
		components: read('recipe'),
		factory: null,
		actions: wire(initialBindings),
		dependencies
	};
}
export function buildPlan(plan: ReturnType<typeof defaultPlan>, available?: string[]) {
	const trusted = defaultPlan();
	for (const key of [
		'version',
		'page',
		'design',
		'layout',
		'factoryDefinition',
		'workspace',
		'factoryTests',
		'pageChecks',
		'data',
		'components',
		'factory',
		'dependencies'
	] as const) {
		assert.deepEqual(plan[key], trusted[key], 'Stale or changed plan section ' + key);
	}
	assert(Array.isArray(plan.actions.policies), 'Define field permissions before building');
	const result = wire(plan.actions.bindings, available, plan.actions.policies);
	if (result.gaps.length) return { gaps: result.gaps };
	const template = readFileSync(out + '/index.html', 'utf8');
	const insertion = '<script type="application/json" id="initial">';
	assert(template.includes(insertion));
	const content = JSON.stringify(result).replaceAll('<', '\\u003c');
	const script = '<script type="application/json" id="action-plan">' + content + '</script>';
	return { gaps: [], html: template.replace(insertion, () => script + insertion) };
}
if (import.meta.main) {
	const path = process.argv[2];
	const plan = path ? JSON.parse(readFileSync(path, 'utf8')) : defaultPlan();
	const result = buildPlan(plan);
	if (!result.html) {
		console.log(result.gaps);
		process.exitCode = 1;
	} else {
		if (!path) writeFileSync(out + '/Plans.plan.json', JSON.stringify(plan, null, 2));
		writeFileSync(out + '/built.html', result.html);
		console.log(
			'Bound the saved plan to the previously compiled page. No new mock modules required.'
		);
	}
}
