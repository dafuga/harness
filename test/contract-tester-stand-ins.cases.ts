import { STAND_IN_UNIT } from './support/contractStandInFixtures';
import type { FileOf, Refusal, Ssr } from './support/contractStandInFixtures.types';

const GAP = 'not-expressible';
const DEFECT = 'contract-defect';

export const returns = (path: string, value?: unknown, functions?: unknown[]) => ({
	path,
	how: 'returns',
	...(value === undefined ? {} : { value }),
	...(functions ? { functions } : {})
});

/** A `functions` list placed on `props.workspace`, and what the refusal must name. */
const fn = (workspace: unknown, reason: string, ...functions: unknown[]): Refusal => ({
	ssr: { props: { workspace }, functions },
	verdict: GAP,
	reason
});
const path = 'workspace.path';
const nested = [returns('a')];

export const FUNCTION_REFUSALS: Refusal[] = [
	fn({}, 'parent workspace.bridge is missing', returns('workspace.bridge.snapshot')),
	fn({ bridge: 'x' }, 'parent workspace.bridge is not a plain', returns('workspace.bridge.go')),
	fn([], 'parent workspace is not a plain object', returns(path)),
	fn({ path: null }, 'ssr.functions[0].path: workspace.path already holds a value', returns(path)),
	fn({}, 'ssr.functions[1].path: workspace.path is given twice', returns(path), returns(path)),
	fn({}, 'ssr.functions[0].value', { path, how: 'rejects', value: 1 }),
	fn({}, 'ssr.functions[0].value', { path, how: 'pending', value: 1 }),
	fn({}, 'ssr.functions[0].functions', { path, how: 'rejects', value: 'no', functions: nested }),
	fn({}, 'ssr.functions[0].functions', returns(path, 'text', nested)),
	fn({}, 'a already holds a value', returns(path, { a: 1 }, nested)),
	fn({}, 'ssr.functions[0].how', { path, how: 'throws' }),
	fn({}, 'unsupported key(s) extra', { path, how: 'returns', extra: 1 })
];

export const build = (file: string, patch: Record<string, unknown> = {}) => ({
	path: 'store',
	file,
	export: 'createStore',
	args: ['seeded'],
	assign: { title: 'T' },
	...patch
});

export function buildRefusals(file: FileOf): Refusal[] {
	const store = file('store.svelte.ts');
	const one = (verdict: string, reason: string, patch = {}, more: Ssr = {}): Refusal => ({
		ssr: { builds: [build(store, patch)], ...more },
		verdict,
		reason
	});
	const missing = 'packages/reports/src/nope.ts';
	return [
		one(DEFECT, `ssr.builds[0].file: ${missing} does not exist`, { file: missing }),
		one(DEFECT, 'ssr.builds[0].export: nope is not exported', { export: 'nope' }),
		one(DEFECT, 'ssr.builds[0].export: LIMIT is not a function', { export: 'LIMIT' }),
		one(DEFECT, `is owned by unit ${STAND_IN_UNIT}`, { file: file('Uses.svelte') }),
		one(DEFECT, 'explode threw: no store today', { export: 'explode' }),
		one(GAP, 'ssr.builds[0].path: store already holds a value', {}, { props: { store: {} } }),
		one(GAP, 'store already holds a value', {}, { functions: [returns('store')] }),
		one(GAP, 'parent store.missing is missing', {}, { functions: [returns('store.missing.go')] }),
		one(GAP, 'unsupported key(s) extra', { extra: 1 }),
		{
			ssr: { builds: [build(store), build(store)] },
			verdict: GAP,
			reason: 'ssr.builds[1].path: store is given twice'
		}
	];
}

export const standIn = (file: string, patch: Record<string, unknown> = {}) => ({
	file,
	exports: { LIMIT: 9 },
	functions: [returns('createStore', {}, [returns('label', 'stand-in')])],
	...patch
});

export function moduleRefusals(file: FileOf): Refusal[] {
	const store = file('store.svelte.ts');
	const one = (verdict: string, reason: string, patch = {}): Refusal => ({
		ssr: { modules: [standIn(store, patch)] },
		verdict,
		reason
	});
	const missing = 'packages/reports/src/store.svelte';
	return [
		one(DEFECT, `ssr.modules[0].file: ${missing} does not exist`, { file: missing }),
		one(DEFECT, 'is the component under test', { file: file('Uses.svelte') }),
		one(DEFECT, `is owned by unit ${STAND_IN_UNIT}`, { file: file('Built.svelte') }),
		one(DEFECT, 'imports "LIMIT"', { exports: {} }),
		one(GAP, 'export createStore is named twice', { exports: { createStore: 1 } }),
		one(GAP, 'a is given twice', { functions: [returns('a'), returns('a')] }),
		one(GAP, 'ssr.modules[0]: has no exports', { exports: {}, functions: [] }),
		one(GAP, 'unsupported key(s) extra', { extra: 1 }),
		{
			ssr: { modules: [standIn(store), standIn(store)] },
			verdict: GAP,
			reason: 'ssr.modules[1].file'
		}
	];
}
