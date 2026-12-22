import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Call, Row, Step, World } from './landFactoryLine.types';

const steps = join(import.meta.dirname, '../../output/built-factories/LandFactory/steps');
const ids = [
	'validate-request',
	'read-change',
	'select-units',
	'run-units',
	'compare-with-main',
	'name-worse-parts',
	'merge-change',
	'record-receipt'
];
const sha = (digit: string) => digit.repeat(40);
export const commits = {
	base: sha('a'),
	source: sha('b'),
	checked: sha('c'),
	moved: sha('d'),
	merge: sha('e')
};
const { base, source, checked, merge } = commits;

/** The built step itself, so a rebuild is tested as it would run. */
export async function step(id: string): Promise<Step> {
	const name = 'execute' + id.replace(/(?:^|-)(\w)/g, (_, c: string) => c.toUpperCase());
	return (await import(pathToFileURL(join(steps, id, id + '.ts')).href))[name] as Step;
}

function openPull(request: Row): Row {
	return {
		number: 731,
		title: 'Tidy the plans list',
		state: 'OPEN',
		isDraft: false,
		isFork: false,
		baseBranch: request.mode === 'direct' ? request.batchBranch : 'main',
		headBranch: 'topic/plans',
		headCommit: source,
		files: ['src/plans.ts']
	};
}

const prepared = {
	baseCommit: base,
	sourceCommit: source,
	headCommit: checked,
	rebased: true,
	worktree: '/checkout',
	files: ['src/plans.ts']
};

/** Keyed by action and, where an action has several, its query. */
function replies(world: World): Record<string, (request: Row) => Row> {
	const { rows = [{ id: 'u1', kind: 'code' }], baseline = [], units = ['u1'] } = world;
	const receipt = { headCommit: checked, rows, baseline, cached: 4, elapsedMs: 1234 };
	return {
		'github:read:change': (request) => ({ pulls: [{ ...openPull(request), ...world.pull }] }),
		'github:read:head': () => ({
			headCommit: world.now?.head ?? source,
			state: world.now?.state ?? 'OPEN'
		}),
		'git:read:prepare': () => prepared,
		'git:read:moved': () => {
			const { base: baseCommit, files, parts } = { base, files: [], parts: [], ...world.now };
			return { baseCommit, files, parts };
		},
		'dependency-graph:read:select': () => ({ units, parts: ['PlansPage'] }),
		'dependency-graph:read:reach':
			world.reach ?? (() => ({ reach: { u1: { parts: ['PlansPage'], pulls: [731] } } })),
		'unit-engine:run': world.engine ?? (() => receipt),
		'pull-request:merge': world.merge ?? (() => ({ status: 'merged', mergeCommit: merge })),
		'tracker:note': world.note ?? ((request) => ({ ok: true, item: request.item }))
	};
}

export function outside(world: World = {}) {
	const calls: { name: string; request: Row }[] = [];
	const answers = replies(world);
	const family = (name: string): Call => {
		return async (action, request) => {
			const key = name + ':' + action;
			calls.push({ name: key, request });
			return answers[request.query ? key + ':' + String(request.query) : key](request);
		};
	};
	const names = ['github', 'git', 'dependency-graph', 'unit-engine', 'pull-request', 'tracker'];
	return { calls, deps: Object.fromEntries(names.map((name) => [name, family(name)])) };
}

/** Run the whole line and return its receipt and every outside call it made. */
export async function land(request: Row, world: World = {}) {
	const { calls, deps } = outside(world);
	let state: Row = { mode: 'land', pr: '731', item: 'abc123', ...request };
	for (const id of ids) state = { ...state, ...(await (await step(id))(state, deps)) };
	const receipt = state.receipt as Row;
	const names = calls.map((call) => call.name);
	return { receipt, calls, names, merged: names.includes('pull-request:merge') };
}

export const visual = (match: number, more: Row = {}): Row => ({
	id: 'u1',
	kind: 'visual',
	part: 'PlansPage',
	match,
	designPassed: match >= 90,
	...more
});
