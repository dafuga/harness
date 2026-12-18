// @harness-uid u_kw7hf3onif
import { codexMessage, usageRecorder } from './factoryRunUsage';
import type { FactoryJsonValue } from './factoryBuild.types';
import { HAIKU, claudeSubscription } from './factoryRunClaude';
import { geminiSubscription, isGeminiModel } from './factoryRunGemini';
import { isMuseModel, museSubscription } from './factoryRunMuse';
import { z } from 'zod';
import { stepFields, modelShape, shapeHint } from './factoryRunLoad';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type * as Run from './factoryRun.types';
import type { FactoryPaidModelContext } from './factoryRunModel.types';

const DEFAULT_RESERVE_USD = 0.3;
const LUNA = 'gpt-6-luna';
const TERRA = 'gpt-6.1-terra';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function subscriptionInput(request: Run.FactoryRunModelRequest) {
	const format =
		request.outputMode === 'text'
			? 'Return raw text only.'
			: 'Return only JSON matching this schema: ' +
				JSON.stringify(z.toJSONSchema(request.schema, { io: 'input', unrepresentable: 'any' }));
	return [request.systemPrompt, request.prompt, format].filter(Boolean).join('\n\n');
}

function subscriptionData(request: Run.FactoryRunModelRequest, output: string) {
	try {
		if (!output.trim()) throw new Error();
		return request.schema.parse(request.outputMode === 'text' ? output : JSON.parse(output));
	} catch {
		throw coded('E_MODEL_OUTPUT', 'Codex returned an invalid factory response.');
	}
}

function subscriptionArgs(model: string) {
	const flags = ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules'];
	const sandbox = ['--skip-git-repo-check', '--sandbox', 'read-only'];
	const config = [
		'approval_policy="never"',
		'features.shell_tool=false',
		'model_provider="openai"',
		'forced_login_method="chatgpt"',
		`model_reasoning_effort="${model === TERRA ? 'low' : 'medium'}"`
	];
	const settings = config.flatMap((value) => ['-c', value]);
	return [...flags, ...sandbox, '-m', model, ...settings, '-'];
}

const unavailable =
	/model[^\n]{0,80}(?:unavailable|not (?:available|supported|found))|model_not_found/i;

async function subscriptionCall(cwd: string, request: Run.FactoryRunModelRequest) {
	const command = new BoundedCommandAdapter();
	const env = { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined };
	const input = subscriptionInput(request);
	for (const model of request.model === TERRA ? [TERRA] : [LUNA, TERRA]) {
		const login = await command
			.run('codex', ['login', 'status'], { cwd, env, timeoutMs: 10000 })
			.catch(() => undefined);
		if (login?.code !== 0 || (login.stderr + login.stdout).trim() !== 'Logged in using ChatGPT')
			throw coded('E_MODEL_AUTH', 'Factory calls require a ChatGPT login in Codex.');
		const result = await command
			.run('codex', subscriptionArgs(model), { cwd, env, input, timeoutMs: 300000 })
			.catch(() => undefined);
		const message = codexMessage(request, model, result);
		if (result?.code === 0) return { model, costUsd: 0, data: subscriptionData(request, message) };
		if (!result || !unavailable.test(result.stderr)) break;
	}
	throw coded('E_MODEL_EXEC', 'Codex subscription request failed.');
}

/** Legacy provider hints cannot select a paid transport. Keep project config out of the CLI. */
export function liveModelCaller(
	_cwd: string,
	_museAdapter?: Run.FactoryRunOptions['museAdapter']
): Run.FactoryRunModelCaller {
	return async (request) => {
		const cwd = await mkdtemp(join(tmpdir(), 'factory-subscription-'));
		try {
			if (request.model === HAIKU)
				return await claudeSubscription(cwd, request, subscriptionInput(request));
			if (isGeminiModel(request.model))
				return await geminiSubscription(cwd, request, subscriptionInput(request));
			if (isMuseModel(request.model))
				return await museSubscription(cwd, request, subscriptionInput(request));
			return await subscriptionCall(cwd, request);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	};
}

/** A caller that refuses: the --mock run hands this to anything that would pay. */
export const mockPaidCallGuard: Run.FactoryRunModelCaller = async (request) => {
	throw coded('E_PAID_CALL_IN_MOCK', `step ${request.stepId} tried a paid model call in MOCK`);
};

/** Run spend ledger: the CLI budget, else the plan's maxRunUsd. */
export function runLedger(spec: Run.FactoryRunSpec, budgetUsd?: number): FactorySpendLedger {
	const maxRunUsd = budgetUsd ?? spec.budget?.maxRunUsd ?? 5;
	return new FactorySpendLedger({ maxRunUsd, reserveBeforeCallUsd: DEFAULT_RESERVE_USD });
}

function stepReserve(ctx: FactoryPaidModelContext, step: Run.FactoryRunStepSpec) {
	return (
		step.ai?.spendCap?.perRunUsd ?? ctx.spec.budget?.reserveBeforeCallUsd ?? DEFAULT_RESERVE_USD
	);
}

function reserve(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung
): number {
	const base = stepReserve(ctx, step);
	const amount = Math.min(
		base,
		rung?.maxBudgetUsd ?? Infinity,
		ctx.testBudgetUsd === undefined ? Infinity : ctx.testBudgetUsd - ctx.ledger.spentUsd
	);
	try {
		if (amount <= 0) throw new Error('No test budget remains for a model call.');
		return ctx.ledger.reserve(amount);
	} catch (error) {
		throw coded('E_BUDGET_CAP', error instanceof Error ? error.message : String(error));
	}
}

async function callModelOnce(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung: FactoryAiLadderRung | undefined,
	params: Omit<Run.FactoryRunModelRequest, 'stepId' | 'maxBudgetUsd'>
) {
	const held = reserve(ctx, step, rung);
	const usage = usageRecorder(ctx.tally, ctx.spec.name, step.id);
	try {
		const res = await ctx.caller({
			...params,
			onUsage: usage.report,
			stepId: step.id,
			maxBudgetUsd: held
		});
		usage.finish(res.model, res.usage);
		ctx.ledger.settle(held, res.costUsd);
		if (res.costUsd > 0) ctx.tally.paidCalls += 1;
		ctx.tally.costUsd += res.costUsd;
		return res.data;
	} catch (error) {
		usage.finish(params.model);
		ctx.ledger.release(held);
		throw error;
	}
}

// Diagnosis is text-only. Preserve the actual PNG in step outputs and receipts.
function diagnosisFact(key: string, value: unknown) {
	return key === 'resultSheetPng' && typeof value === 'string' && value.startsWith('iVBOR')
		? '[PNG omitted from diagnosis]'
		: value;
}
function modelFacts(name: string, spec: Run.FactoryRunStepSpec, facts: Record<string, unknown>) {
	const step = spec.id;
	// UIPlanFactory infer-data asks only for the DOM inventory. Later steps still need the captures.
	if (name === 'UIPlanFactory' && step === 'infer-data') {
		const entries = Object.entries(facts).filter(
			([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === 'domelementinventory'
		);
		return JSON.stringify(Object.fromEntries(entries));
	}
	if (name === 'UIPlanFactory' && step === 'plan-sections' && spec.inputs?.length) {
		const keys = new Set(spec.inputs);
		return JSON.stringify(
			Object.fromEntries(Object.entries(facts).filter(([key]) => keys.has(key)))
		);
	}
	const diagnosis = name === 'TestFactory' && step === 'diagnose-failures';
	return JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2);
}

function stepPrompt(name: string, id: string, prompt: string, facts: Record<string, unknown>) {
	const rows = facts['judge-rows'];
	if (name !== 'UIBuildFactory' || id !== 'code-part') return prompt;
	if (Array.isArray(rows) && rows.length > 1)
		prompt =
			'Return one complete ui-part-code module covering every judge row in wave dependency order. Use the prepared target and wave-work. Implement each named part with working content, accessible landmarks and labels. Keep the module concise.';
	return `${prompt} For rows with states, accept an optional string state prop. Render the corresponding UI for every named state and expose the active name as data-state on the visible data-part element. Preserve the default behavior when omitted.`;
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung,
	shapeExample?: FactoryJsonValue
) {
	const outputs = step.outputs ?? [];
	const model = rung?.model ?? step.ai?.model ?? LUNA;
	const effort = rung?.effort ?? step.ai?.effort ?? 'medium';
	const example = modelShape(ctx.spec.name, step, shapeExample);
	const hint = shapeHint(example);
	return async (
		request: Pick<
			Run.FactoryRunModelRequest,
			'prompt' | 'systemPrompt' | 'temperature' | 'maxTokens' | 'outputMode'
		> & { facts: Record<string, unknown> }
	) => {
		const fields = stepFields(outputs, model, example);
		const text = request.outputMode === 'text';
		const schema = text ? z.string() : fields.schema;
		const facts = modelFacts(ctx.spec.name, step, request.facts);
		const promptText = stepPrompt(ctx.spec.name, step.id, request.prompt, request.facts);
		const boundary =
			ctx.spec.name === 'UIBuildFactory' &&
			['code-part', 'test-part-and-eye-review'].includes(step.id)
				? 'Hub page scope overrides conflicting plan rows, examples and sheet chrome. Generate and judge the content area only. Never add or require the sidebar, top bar, account menu, phone tabs, Chief of Staff button or dock, or Work/Personal switch. The assembled shell supplies them. Keep in-content headings, back links, local filters and required actions. Never duplicate a shared shell inside a page. Evaluate shell placement only at assembly. '
				: '';
		const basePrompt = `${boundary}${promptText}${text ? '' : hint + fields.hint}\n\nFacts:\n${facts}`;
		const data = await callModelOnce(ctx, step, rung, {
			systemPrompt: request.systemPrompt,
			outputMode: request.outputMode,
			maxTokens: request.maxTokens,
			temperature: request.temperature,
			model,
			effort,
			prompt: basePrompt,
			schema
		});
		return text ? data : fields.restore(data);
	};
}
