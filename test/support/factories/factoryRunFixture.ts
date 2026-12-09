import { mkdirSync, writeFileSync } from 'node:fs';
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
	{ name: 'sneaky', steps: ['brief', 'sneak'] }
];

function writeJson(path: string, value: unknown) {
	writeFileSync(path, `${JSON.stringify(value, null, '\t')}\n`);
}

/** Write the Relay plan and its built steps under `root`; the draft step's success sample scripts `$model`. */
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
