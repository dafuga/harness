import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { mergeInferredProposal } from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import { coverage, planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { correctDeclaredStepPort } from '../src/commands/development-tooling/factory-command/uiWiringPlanPorts';
import {
	buildInstructions,
	wireStep
} from '../src/commands/development-tooling/factory-command/uiWiringRun';
import {
	NEEDS_ANSWER_COMPONENT,
	NEEDS_LIST_COMPONENT,
	NEEDS_OPTION_CHOICE_COMPONENT,
	NEEDS_READ_FACTORY,
	NEEDS_READ_PORT,
	NEEDS_READ_STEP,
	NEEDS_SUBMIT_FACTORY,
	NEEDS_SUBMIT_PORT,
	NEEDS_SUBMIT_STEP,
	needsAnswerBindings,
	needsAnswerStates,
	needsInventory,
	needsListBindings,
	needsListStates,
	needsOptionChoiceBindings,
	needsOptionChoiceStates,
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
		apiRequest: 'GET /api/needs-you'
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
// Seed a temp repo with the REAL committed ReadOpenAsks and SubmitAnswer designs
// plus built-step entries, so resolveOwner retention is proved against them.
function seedFactory(root: string) {
	for (const [factory, stepId] of [
		[NEEDS_READ_FACTORY, NEEDS_READ_STEP],
		[NEEDS_SUBMIT_FACTORY, NEEDS_SUBMIT_STEP]
	] as const) {
		const design = join(repoRoot, `designs/factories/${factory}/factory.json`);
		write(root, `designs/factories/${factory}/factory.json`, readFileSync(design, 'utf8'));
		const fn =
			'execute' +
			stepId
				.split('-')
				.map((p) => p[0].toUpperCase() + p.slice(1))
				.join('');
		write(
			root,
			`output/built-factories/${factory}/steps/${stepId}/${stepId}.ts`,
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

test('planUi corrects per-sample actions to verified ReadOpenAsks and SubmitAnswer steps', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		const plan = answerPlanAt(repo.root);
		const actions = plan.bindings.filter((b) => b.kind === 'action');
		expect(actions).toHaveLength(1);
		expect(actions[0]).toMatchObject({
			prop: 'submitAnswer',
			factory: NEEDS_SUBMIT_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: NEEDS_SUBMIT_PORT,
			apiRequest: 'POST /api/hub-home/chat'
		});
		expect(actions[0].moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		const fields = plan.bindings.filter((b) => b.kind === 'field');
		expect(fields.map((b) => b.prop).sort()).toEqual(['ask', 'confirm', 'options', 'question', 'sampleMode', 'title']);
		for (const field of fields.filter((f) => f.prop !== 'sampleMode')) {
			expect(field).toMatchObject({
				factory: NEEDS_READ_FACTORY,
				step: NEEDS_READ_STEP,
				port: NEEDS_READ_PORT,
				apiRequest: 'GET /api/needs-you'
			});
			expect(field.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		}
		expect(fields.find((f) => f.prop === 'sampleMode')).toMatchObject({
			factory: 'ui-local',
			moduleSha256: null
		});
		expect(plan.issues.join('\n')).toMatch(/exactly one submit action[\s\S]*per-sample/);
		expect(plan.issues.some((i) => i.includes('Unmapped'))).toBe(false);
		expect(plan.issues.some((i) => i.includes('Unverified'))).toBe(false);
		expect(JSON.stringify(plan.bindings)).not.toContain('NeedsYouAnswerFactory');
		expect(JSON.stringify(plan.bindings)).not.toContain('tracker-overview');
		expect(JSON.stringify(plan.bindings)).not.toContain('approveRecommended');
	});
});

test('planUi on the real root verifies ReadOpenAsks and SubmitAnswer for NeedsYouAnswer, List and OptionChoice', () => {
	const answer = needsAnswerBindings();
	const cleanAnswer = planUi(repoRoot, 'HubNeedsYouAnswerPage', needsInventory(answer), {
		bindings: answer,
		states: needsAnswerStates()
	});
	expect(cleanAnswer.issues).toEqual([]);
	for (const comp of cleanAnswer.components ?? []) expect(comp.missingFactories).toEqual([]);
	for (const row of cleanAnswer.bindings.filter((b) => b.kind !== 'route' && b.factory !== 'ui-local')) {
		expect(row.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(row.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
	}
	expect(cleanAnswer.bindings.find((b) => b.prop === 'sampleMode')).toMatchObject({
		factory: 'ui-local',
		moduleSha256: null
	});

	const list = needsListBindings();
	const cleanList = planUi(repoRoot, 'HubNeedsYouListPage', needsInventory(list), {
		bindings: list,
		states: needsListStates()
	});
	expect(cleanList.issues).toEqual([]);
	expect(cleanList.bindings[1]).toMatchObject({
		factory: NEEDS_READ_FACTORY,
		step: NEEDS_READ_STEP,
		port: NEEDS_READ_PORT,
		apiRequest: 'GET /api/needs-you'
	});
	expect(cleanList.bindings[1].moduleSha256).toMatch(/^[a-f0-9]{64}$/);

	const option = needsOptionChoiceBindings();
	const cleanOption = planUi(repoRoot, 'OptionChoice', needsInventory(option), {
		bindings: option,
		states: needsOptionChoiceStates()
	});
	expect(cleanOption.issues).toEqual([]);
	expect(cleanOption.components).toEqual([
		{
			component: NEEDS_OPTION_CHOICE_COMPONENT,
			actions: ['submitAnswer -> SubmitAnswer.submit-answer'],
			fields: ['confirm -> ReadOpenAsks.read-open-asks', 'options -> ReadOpenAsks.read-open-asks'],
			missingFactories: []
		}
	]);
	for (const row of cleanOption.bindings) {
		expect(row.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(row.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
	}

	const wrongPlan = answerPlanAt(repoRoot);
	expect(wrongPlan.issues.join('\n')).toMatch(/exactly one submit action[\s\S]*per-sample/);
	expect(wrongPlan.issues.some((i) => i.includes('not declared'))).toBe(false);
	expect(wrongPlan.issues.some((i) => i.includes('Typed binding'))).toBe(false);
	expect(wrongPlan.issues.some((i) => i.includes('Unmapped'))).toBe(false);
	expect(wrongPlan.issues.some((i) => i.includes('Unverified'))).toBe(false);
});

test('mergeInferredProposal and planUi collapse OptionChoice fixture props through command', () => {
	const domElements = [
		{ tag: 'input', selector: 'input#oc-choice-deploy', label: 'input#oc-choice-deploy' },
		{ tag: 'input', selector: 'input#oc-choice-staging', label: 'input#oc-choice-staging' },
		{ tag: 'input', selector: 'input#oc-choice-hold', label: 'input#oc-choice-hold' },
		{ tag: 'input', selector: 'input#oc-choice-other', label: 'input#oc-choice-other' },
		{
			tag: 'input',
			selector: 'input#oc-other-text.oc-other-input',
			label: 'input#oc-other-text.oc-other-input'
		},
		{ tag: 'button', selector: 'button.oc-primary', label: 'button.oc-primary' },
		{ tag: 'button', selector: 'button.oc-secondary', label: 'button.oc-secondary' }
	];
	const merged = mergeInferredProposal(
		repoRoot,
		{ kind: 'component', 'target name': 'OptionChoice', domElements },
		{}
	);
	const plan = planUi(repoRoot, 'OptionChoice', domElements, merged);
 const committedIssues:string[]=[];
 coverage(plan.inventory,plan,committedIssues);
 expect(committedIssues).toEqual([]);
	expect(plan.issues).toEqual([]);
	expect(plan.bindings.map((b) => `${b.kind}:${b.prop}:${b.factory}.${b.step}.${b.port}`)).toEqual([
		'field:confirm:ReadOpenAsks.read-open-asks.asks',
		'field:options:ReadOpenAsks.read-open-asks.asks',
		'action:submitAnswer:SubmitAnswer.submit-answer.choice'
	]);
	expect(JSON.stringify(plan.bindings)).not.toContain('OptionChoiceFactory');
	expect(JSON.stringify(plan.bindings)).not.toContain('inputOcChoice');
	expect(JSON.stringify(plan.bindings)).not.toContain('buttonOcPrimary');
});

test('correctDeclaredStepPort canonicalizes ReadOpenAsks and SubmitAnswer port aliases', () => {
	expect(
		correctDeclaredStepPort(repoRoot, {
			kind: 'field',
			factory: NEEDS_READ_FACTORY,
			step: NEEDS_READ_STEP,
			port: 'openAsks'
		}).port
	).toBe(NEEDS_READ_PORT);
	expect(
		correctDeclaredStepPort(repoRoot, {
			kind: 'action',
			factory: NEEDS_SUBMIT_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: 'option'
		}).port
	).toBe(NEEDS_SUBMIT_PORT);
	expect(
		correctDeclaredStepPort(repoRoot, {
			kind: 'action',
			factory: NEEDS_SUBMIT_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: 'text'
		}).port
	).toBe(NEEDS_SUBMIT_PORT);
});

test('planUi corrects the list plan: only Confirm submits, per-option action removed with an issue', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		const plan = planUi(repo.root, 'HubNeedsYouListPage', needsInventory(listWrongRows), {
			bindings: listWrongRows,
			states: needsListStates()
		});
		expect(plan.bindings.filter((b) => b.kind === 'action' && b.factory !== 'ui-local')).toMatchObject([{ prop: 'submitAnswer' }]);
		expect(plan.bindings).toHaveLength(7);
		expect(plan.bindings[0]).toMatchObject({ kind: 'route', route: '/needs-you/:itemId' });
		expect(plan.bindings.find((b) => b.prop === 'asks')).toMatchObject({
			kind: 'field',
			prop: 'asks',
			factory: NEEDS_READ_FACTORY,
			step: NEEDS_READ_STEP,
			port: NEEDS_READ_PORT,
			apiRequest: 'GET /api/needs-you'
		});
		expect(plan.bindings.find((b) => b.prop === 'asks')?.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(plan.issues.join('\n')).toMatch(/list tiles[\s\S]*must not bind actions/);
	});
});

test('buildInstructions append the Needs-you prompt for Needs and OptionChoice targets only', async () => {
	await withTempRepo(async (repo) => {
		seedFactory(repo.root);
		for (const draft of [false, true]) {
			const text = buildInstructions(answerPlanAt(repo.root), draft);
			expect(text, `draft=${draft}`).toContain('Needs-you and OptionChoice generation');
			expect(text).toContain('ReadOpenAsks.read-open-asks');
			expect(text).toContain('SubmitAnswer.submit-answer');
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
		expect(buildInstructions(cart, false)).not.toContain('Needs-you and OptionChoice generation');
		expect(buildInstructions(cart, true)).not.toContain('Needs-you and OptionChoice generation');
	});
});

test('wireStep infer-data CLI path injects the Needs-you prompt for Needs and OptionChoice targets', async () => {
	for (const target of [
		'HubNeedsYouAnswerPage',
		'HubNeedsYouListPage',
		'NeedsYouAnswer',
		'OptionChoice'
	]) {
		const prompt = await inferPrompt(target);
		expect(prompt, target).toContain('Needs-you and OptionChoice generation');
		expect(prompt).toContain('ReadOpenAsks.read-open-asks');
		expect(prompt).toContain('SubmitAnswer.submit-answer');
	}
	const cart = await inferPrompt('Cart');
	expect(cart).not.toContain('Needs-you and OptionChoice generation');
	expect(needsPromptForTarget('Cart')).toBe('');
});
