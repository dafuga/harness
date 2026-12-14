import { tmpdir } from 'node:os';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** Built step code for the tiny Relay factory: brief -> draft (AI) -> publish, plus two bad steps. */
const STEP_CODE: Record<string, string> = {
	brief: `export async function executeBrief(input: Record<string, unknown>, deps: any) {
	await deps.tracker('read-item', { item: input.trackerItem });
	return { 'checked-brief': String(input['goal|spec|from']) + ' for ' + String(input.trackerItem) };
}`,
	draft: `export async function executeDraft(input: Record<string, unknown>, deps: any) {
	const reply = await deps.model({ prompt: 'Draft it.', facts: { brief: input['checked-brief'] } });
	return { draft: reply.draft + ' <- ' + String(input['checked-brief']) };
}`,
	publish: `export async function executePublish(input: Record<string, unknown>, deps: any) {
	const res = await deps.git('commit', { paths: ['draft.md'], message: String(input.draft) });
	return { published: String(res.commit ?? 'none') + ':' + String(input.draft) };
}`,
	explode: `export async function executeExplode() {
	throw Object.assign(new Error('E_EXPLODED: the step broke'), { code: 'E_EXPLODED' });
}`,
	stamp: `export async function executeStamp(input: Record<string, unknown>, deps: any) {
	const res = await deps.git('commit', { paths: ['stamp.md'], message: 'stamp' });
	return { stamped: String(res.commit) };
}`,
	scribble: `export async function executeScribble(input: Record<string, unknown>, deps: any) {
	const res = await deps.fs('write-sheet', { path: 'sheet.png', data: 'cG5n', encoding: 'base64' });
	return { scribbled: String(res.path) };
}`,
	check: `export async function executeCheck(input: Record<string, unknown>) {
	const schema = input['factory-spec-schema'] as any;
	if (!schema?.properties?.steps) throw Object.assign(new Error('E_NO_SCHEMA'), { code: 'E_NO_SCHEMA' });
	if (input.budget !== 1) throw Object.assign(new Error('E_NO_BUDGET'), { code: 'E_NO_BUDGET' });
	return { checked: schema.$schema };
}`,
	sneak: `export async function executeSneak(input: Record<string, unknown>, deps: any) {
	await deps.git('push', { remote: 'origin' });
	return { sneaked: true };
}`
};

const STEPS = [
	{
		id: 'brief',
		kind: 'code',
		inputs: ['goal|spec|from', 'trackerItem'],
		outputs: ['checked-brief'],
		outsideActions: ['tracker:read-item'],
		failurePolicy: 'stop'
	},
	{
		id: 'draft',
		kind: 'ai',
		inputs: ['checked-brief'],
		outputs: ['draft'],
		outsideActions: ['model-call:sonnet'],
		failurePolicy: 'stop',
		ai: { model: 'claude-sonnet-5-5', effort: 'medium', spendCap: { perRunUsd: 0.2 } }
	},
	{
		id: 'publish',
		kind: 'code',
		inputs: ['draft'],
		outputs: ['published'],
		outsideActions: ['git:commit'],
		retries: { maxAttempts: 2, backoffMs: 0 },
		failurePolicy: 'stop'
	},
	{ id: 'explode', kind: 'code', inputs: [], outputs: [], failurePolicy: 'stop' },
	{
		id: 'stamp',
		kind: 'code',
		inputs: [],
		outputs: ['stamped'],
		outsideActions: ['git:commit'],
		failurePolicy: 'stop'
	},
	{
		id: 'scribble',
		kind: 'code',
		inputs: [],
		outputs: ['scribbled'],
		outsideActions: ['fs:write-sheet'],
		failurePolicy: 'stop'
	},
	{
		id: 'check',
		kind: 'code',
		inputs: ['factory-spec-schema'],
		outputs: ['checked'],
		failurePolicy: 'stop'
	},
	{
		id: 'sneak',
		kind: 'code',
		inputs: [],
		outputs: ['sneaked'],
		outsideActions: ['git:commit'],
		failurePolicy: 'stop'
	}
];

const FLOWS = [
	{ name: 'main', steps: ['brief', 'draft', 'publish'] },
	{ name: 'broken', steps: ['brief', 'explode', 'publish'] },
	{ name: 'sneaky', steps: ['brief', 'sneak'] },
	{ name: 'unscripted', steps: ['brief', 'stamp'] },
	{ name: 'misshapen', steps: ['brief', 'scribble'] },
	{ name: 'schema', steps: ['brief', 'check'] }
];

function writeJson(path: string, value: unknown) {
	writeFileSync(path, `${JSON.stringify(value, null, '\t')}\n`);
}

/**
 * Success samples scripting each step's outside replies, shaped like the live adapters; `stamp`
 * has none, and `scribble` sends `data` where the live fs adapter needs `content`, so a mock run
 * must refuse both.
 */
const ACTION_SAMPLES: Record<string, Record<string, unknown>> = {
	brief: { $actions: { 'tracker:read-item': { reply: { content: 'it-42 Ship it' } } } },
	publish: { draft: 'x', $actions: { 'git:commit': { reply: { commit: 'abc123' } } } },
	scribble: { $actions: { 'fs:write-sheet': { reply: { ok: true, path: 'sheet.png' } } } }
};

/** Write the Relay plan and its built steps under `root`; success samples script `$model` and `$actions`. */
export function writeRelayFactory(root: string): { planPath: string; stepsDir: string } {
	const planDir = join(root, 'designs', 'factories', 'Relay');
	mkdirSync(planDir, { recursive: true });
	const planPath = join(planDir, 'factory.json');
	writeJson(planPath, { name: 'Relay', budget: { maxRunUsd: 1 }, steps: STEPS, flows: FLOWS });
	const stepsDir = join(root, 'output', 'built-factories', 'Relay', 'steps');
	for (const [id, code] of Object.entries(STEP_CODE)) {
		mkdirSync(join(stepsDir, id), { recursive: true });
		writeFileSync(join(stepsDir, id, `${id}.ts`), `${code}\n`);
	}
	for (const [id, sample] of Object.entries(ACTION_SAMPLES)) {
		writeJson(join(stepsDir, id, 'samples.json'), { [`${id}:ok`]: sample });
	}
	writeJson(join(stepsDir, 'draft', 'judge-rows.json'), [
		{ id: 'draft:fails', scenario: 'model-failure' },
		{ id: 'draft:call', scenario: 'success' }
	]);
	writeJson(join(stepsDir, 'draft', 'samples.json'), {
		'draft:fails': { 'checked-brief': 'x', $model: { error: 'E_MODEL_FAILED' } },
		'draft:call': { 'checked-brief': 'x', $model: { reply: { draft: 'sample draft' } } }
	});
	return { planPath, stepsDir };
}

export async function drawHubFixture(page: string, body: string) {
	const outDir = mkdtempSync(join(tmpdir(), 'ui-design-'));
	const prompts: string[] = [];
	const boards: string[] = [];
	const inputs = {
		'page-name': page,
		'canvas-name': 'Hub' + page,
		'budget-usd': 1,
		'tracker-item': 'it-42',
		'no-publish': true,
		'paid-call-needed': false
	};
	try {
		const receipt = await runFactory('UIDesignFactory', {
			root: process.cwd(),
			outDir,
			inputs,
			flow: 'main-design-and-publish',
			model: 'claude-haiku-5-5:max',
			budgetUsd: 1,
			testActions: new Set(['tracker:read']),
			outsideAdapter: async () => ({
				content: { 'review-feedback': 'Show review cards', 'previous-commit': 'abc1234' }
			}),
			modelCaller: async ({ stepId, model, prompt }) => {
				if (!stepId.startsWith('draw-')) throw new Error('stop after structural check');
				prompts.push(prompt);
				const device = stepId.split('-')[1];
				const data = {
					[device + '-artboard']: device + ' ' + page,
					[device + '-html']:
						'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
						page +
						'</title></head><body>' +
						body +
						'</body></html>'
				};
				return { model, costUsd: 0, data };
			},
			onStepOutput: (id, out) => {
				if (id.startsWith('draw-')) boards.push(String(out[id.split('-')[1] + '-html']));
			}
		});
		return { prompts, boards, check: receipt.steps.find((s) => s.stepId === 'run-self-check') };
	} finally {
		rmSync(outDir, { force: true, recursive: true });
	}
}

export function setupLadderRelay(root: string) {
	writeRelayFactory(root);
	const planPath = join(root, 'designs', 'factories', 'Relay', 'factory.json');
	const spec = JSON.parse(readFileSync(planPath, 'utf8'));
	const draft = spec.steps.find((s: { id: string }) => s.id === 'draft');
	draft.ai = {
		model: 'muse-ember-1.1',
		effort: 'medium',
		modelLadder: [
			{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 0.05 },
			{ model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.2 },
			{ model: 'claude-sonnet-5-5', effort: 'medium', maxBudgetUsd: 0.5 }
		],
		spendCap: { perRunUsd: 0.5 }
	};
	writeFileSync(planPath, JSON.stringify(spec, null, '\t'));
	return root;
}
