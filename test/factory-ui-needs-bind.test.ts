import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	buildInstructions,
	wireStep
} from '../src/commands/development-tooling/factory-command/uiWiringRun';
import {
	NEEDS_ANSWER_COMPONENT,
	NEEDS_LIST_COMPONENT,
	needsAnswerBindings,
	needsAnswerStates,
	needsInventory,
	needsListStates,
	needsPromptForTarget,
	type NeedsBindingRow
} from '../src/commands/development-tooling/factory-command/uiWiringNeedsCommand';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
// Defective discovered wiring: hard-coded per-sample answer actions over
// GET overview reads, plus a pick action inside form-free list tiles.
const wrong = (
	prop: string,
	slug: string,
	over: Partial<NeedsBindingRow> = {}
): NeedsBindingRow => ({
	kind: 'action',
	selector: `button#pg-${slug}`,
	label: prop,
	component: NEEDS_ANSWER_COMPONENT,
	prop,
	factory: 'NeedsYouAnswerFactory',
	step: `handle-${slug}`,
	port: 'authorizedResponseData',
	apiRequest: 'GET /api/tracker-overview',
	...over
});
const routeRow = needsAnswerBindings().filter((b) => b.kind === 'route')[0];
const wrongAnswerRows: NeedsBindingRow[] = [
	routeRow,
	wrong('approveRecommendedUseThisLayoutOnRemainingPages', 'approve-recommended'),
	wrong('otherGiveADifferentAnswer', 'other-give-a-different-answer', { port: 'differentAnswer' })
];
const listWrongRows: NeedsBindingRow[] = [
	wrong('submitAnswer', 'ny-pick', {
		selector: 'button.ny-pick',
		component: NEEDS_LIST_COMPONENT,
		step: 'submit-answer',
		port: 'option',
		apiRequest: 'POST /api/hub-home/chat'
	}),
	{
		kind: 'field',
		selector: 'section#ny-list',
		label: 'Open asks',
		component: NEEDS_LIST_COMPONENT,
		prop: 'asks',
		factory: 'NeedsYouAnswerFactory',
		step: 'load-open-asks',
		port: 'openAsks',
		apiRequest: 'GET /api/hub-home'
	}
];
type StepFn = (
	input: Record<string, unknown>,
	deps: Record<string, unknown>
) => Promise<Record<string, unknown>>;

function write(root: string, file: string, text: string) {
	const dest = join(root, file);
	mkdirSync(dirname(dest), { recursive: true });
	writeFileSync(dest, text);
}
// Seed a temp repo with the REAL committed factory design plus built-step
// entries, so resolveOwner retention is proved against the adopted design.
function seedFactory(root: string) {
	const design = join(repoRoot, 'designs/factories/NeedsYouAnswerFactory/factory.json');
	write(root, 'designs/factories/NeedsYouAnswerFactory/factory.json', readFileSync(design, 'utf8'));
	for (const id of ['load-open-ask', 'load-open-asks', 'submit-answer', 'submit-other-answer']) {
		const fn =
			'execute' +
			id
				.split('-')
				.map((p) => p[0].toUpperCase() + p.slice(1))
				.join('');
		write(
			root,
			`output/built-factories/NeedsYouAnswerFactory/steps/${id}/${id}.ts`,
			`export async function ${fn}() { return {}; }\n`
		);
	}
}
function answerPlanAt(root: string) {
	return planUi(root, 'HubNeedsYouAnswerPage', needsInventory(wrongAnswerRows), {
		bindings: wrongAnswerRows,
		states: needsAnswerStates()
	});
}
// The real CLI wiring entry (factoryRunRunner wireStep) for infer-data:
// capture the system prompt the model receives for a target name.
async function inferPrompt(target: string): Promise<string> {
	let captured = '';
	const fn: StepFn = async (_input, deps) => {
		const model = deps.model as (req: Record<string, unknown>) => Promise<unknown>;
		captured = String(await model({ systemPrompt: 'BASE' }));
		return {};
	};
	const cfg = {
		root: repoRoot,
		mock: false,
		spec: { name: 'UIPlanFactory' },
		stepsDir: repoRoot,
		outDir: repoRoot
	} as never;
	const wired = wireStep(
		cfg,
		{ bag: {} } as never,
		{ uiProjectRoot: repoRoot } as never,
		'infer-data'
	)({ fn, actions: {} } as never) as unknown as { fn: StepFn };
	await wired.fn(
		{ name: target, kind: 'page' },
		{ model: async (req: Record<string, unknown>) => req.systemPrompt }
	);
	return captured;
}

test('planUi corrects per-sample actions to the adopted factory steps (seeded real design)', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		const plan = answerPlanAt(repo.root);
		const actions = plan.bindings.filter((b) => b.kind === 'action');
		expect(actions).toHaveLength(1);
		expect(actions[0]).toMatchObject({
			prop: 'submitAnswer',
			factory: 'NeedsYouAnswerFactory',
			step: 'submit-answer',
			port: 'option',
			apiRequest: 'POST /api/hub-home/chat'
		});
		expect(actions[0].moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		const fields = plan.bindings.filter((b) => b.kind === 'field');
		expect(fields.map((b) => b.prop).sort()).toEqual(['confirm', 'options', 'question', 'title']);
		for (const field of fields) {
			expect(field).toMatchObject({
				factory: 'NeedsYouAnswerFactory',
				step: 'load-open-ask',
				apiRequest: 'GET /api/hub-home'
			});
			expect(field.port).toBe(field.prop);
		}
		expect(plan.issues.join('\n')).toMatch(/exactly one submit action[\s\S]*per-sample/);
		expect(plan.issues.some((i) => i.includes('Unmapped'))).toBe(false);
		expect(plan.issues.some((i) => i.includes('Unverified'))).toBe(false);
		expect(JSON.stringify(plan.bindings)).not.toContain('tracker-overview');
		expect(JSON.stringify(plan.bindings)).not.toContain('approveRecommended');
	});
});

test('planUi on the real root records fail-closed issues with no stale-pin or catalogue noise', () => {
	// Built load/submit steps land with the needsfactory build; until then
	// resolveOwner may mark rows unverified. The issue side must hold now.
	const plan = answerPlanAt(repoRoot);
	expect(plan.issues.join('\n')).toMatch(/exactly one submit action[\s\S]*per-sample/);
	expect(plan.issues.some((i) => i.includes('not declared'))).toBe(false);
	expect(plan.issues.some((i) => i.includes('Typed binding'))).toBe(false);
	expect(plan.issues.some((i) => i.includes('Unmapped'))).toBe(false);
});

test('planUi corrects the list plan: asks field only, pick action removed with an issue', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		const plan = planUi(repo.root, 'HubNeedsYouListPage', needsInventory(listWrongRows), {
			bindings: listWrongRows,
			states: needsListStates()
		});
		expect(plan.bindings.filter((b) => b.kind === 'action')).toEqual([]);
		expect(plan.bindings).toHaveLength(2);
		expect(plan.bindings[0]).toMatchObject({ kind: 'route', route: '/needs-you' });
		expect(plan.bindings[1]).toMatchObject({
			kind: 'field',
			prop: 'asks',
			step: 'load-open-asks',
			port: 'openAsks',
			apiRequest: 'GET /api/hub-home'
		});
		expect(plan.bindings[1].moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(plan.issues.join('\n')).toMatch(/list tiles[\s\S]*must not bind actions/);
	});
});

test('buildInstructions append the Needs-you prompt for Needs targets only', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		for (const draft of [false, true]) {
			const text = buildInstructions(answerPlanAt(repo.root), draft);
			expect(text, `draft=${draft}`).toContain('Needs-you generation');
			expect(text).toContain('load-open-ask');
			expect(text).toContain('submit-answer');
			expect(text).toContain('submit-other-answer');
			expect(text).toContain('POST /api/hub-home/chat');
			expect(text).toContain('{#each options');
			expect(text).toContain('Recommended');
		}
	});
	await withTempRepo(async (repo) => {
		const cartRow = Object.assign({}, routeRow, {
			selector: '#cart',
			label: 'Cart',
			component: 'src/Cart.svelte',
			prop: 'goCart',
			step: '/cart',
			route: '/cart'
		});
		const cart = planUi(repo.root, 'Cart', [{ kind: 'route', selector: '#cart', label: 'Cart' }], {
			bindings: [cartRow],
			states: uiStates.map((name) => ({ name, when: 'Cart is ' + name, shows: 'Show cart' }))
		});
		expect(buildInstructions(cart, false)).not.toContain('Needs-you generation');
		expect(buildInstructions(cart, true)).not.toContain('Needs-you generation');
	});
});

test('wireStep infer-data CLI path injects the Needs-you prompt by target name', async () => {
	for (const target of ['HubNeedsYouAnswerPage', 'HubNeedsYouListPage', 'NeedsYouAnswer']) {
		const prompt = await inferPrompt(target);
		expect(prompt, target).toContain('Needs-you generation');
		expect(prompt).toContain('submit-other-answer');
	}
	const cart = await inferPrompt('Cart');
	expect(cart).not.toContain('Needs-you generation');
	expect(needsPromptForTarget('Cart')).toBe('');
});
