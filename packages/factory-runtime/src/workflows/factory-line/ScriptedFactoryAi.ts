import { z } from 'zod';
import type { FactoryAiStep, FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryCallContext } from './factoryLineRun.types';
import type {
	FactoryClock,
	FactoryLineRunnerOptions,
	FactoryStepContext
} from './FactoryLineRunner.types';
import type {
	FactoryAiModel,
	FactoryAiReplay,
	FactoryAiRequest,
	FactoryAiToolCall
} from './ScriptedFactoryAi.types';

const name = z.string().trim().min(1);
const tool = z.strictObject({ tool: name, action: name, target: name, input: z.json() });
const turn = z
	.strictObject({
		model: name,
		costUsd: z.number().nonnegative(),
		delayMs: z.number().int().nonnegative().optional(),
		tools: z.array(tool).optional(),
		output: z.record(z.string(), z.json()).optional(),
		error: name.optional()
	})
	.refine((row) => (row.output === undefined) !== (row.error === undefined));
const conversation = z.array(turn).min(1);
const fixture = z.object({
	success: conversation,
	refusedAction: conversation,
	modelFailure: conversation
});

function scriptFor(step: FactoryAiStep, replay: FactoryAiReplay) {
	const key = step.mock.fixture;
	if (step.mock.mode !== 'scripted-replay' || !key || !Object.hasOwn(replay.fixtures, key))
		throw new FactoryLineError('missing scripted fixture for ' + step.id);
	const parsed = fixture.safeParse(replay.fixtures[key]);
	if (!parsed.success || !Object.hasOwn(parsed.data, replay.scenario))
		throw new FactoryLineError('invalid AI fixture for ' + step.id);
	const file = step.ai.promptFile;
	if (!Object.hasOwn(replay.prompts, file) || !replay.prompts[file]?.trim())
		throw new FactoryLineError('missing approved prompt ' + file);
	return { prompt: replay.prompts[file], turns: parsed.data[replay.scenario] };
}

/** A data-only adapter. Both interfaces consume the same priced fixture turn. */
export function scriptedModel(row: z.infer<typeof turn>, clock: FactoryClock): FactoryAiModel {
	async function call(request: FactoryAiRequest) {
		request.signal.throwIfAborted();
		if (row.model !== request.rung.model) throw new FactoryLineError('fixture model mismatch');
		if (row.delayMs) await clock.sleep(row.delayMs, request.signal);
		request.signal.throwIfAborted();
		return globalThis.structuredClone(row);
	}
	return {
		call,
		async *session(request) {
			const { tools, ...reply } = await call(request);
			for (const call of tools ?? []) yield { call };
			yield { reply };
		}
	};
}

function admit(
	step: FactoryAiStep,
	history: { time: number; cost: number }[],
	time: number,
	cost: number
) {
	const cap = step.ai.spendCap;
	for (const limit of ['perRunUsd', 'perMinuteUsd'] as const) {
		const spent = history.reduce(
			(sum, row) => (limit === 'perRunUsd' || row.time > time - 60000 ? sum + row.cost : sum),
			0
		);
		if (!Number.isFinite(cap[limit]) || spent + cost > cap[limit] + 1e-9)
			throw new FactoryLineError('AI budget refused: ' + limit);
	}
	history.push({ time, cost });
}

/** A fresh replay per line run shares step budgets across concurrent branches and retries. */
export class ScriptedFactoryAi {
	private readonly scripts = new Map<string, ReturnType<typeof scriptFor>>();
	private readonly history = new Map<string, { time: number; cost: number }[]>();
	private readonly deadlines = new Map<string, number>();
	constructor(
		private readonly options: FactoryLineRunnerOptions,
		private readonly clock: FactoryClock
	) {
		const { spec, scriptedAi, checks } = options;
		if (!scriptedAi || spec.context.environment !== 'mock')
			throw new FactoryLineError('AI replay requires mock context');
		for (const step of spec.steps) {
			if (step.kind !== 'ai') continue;
			const check = step.ai.validationCheck.name;
			if (!checks || !Object.hasOwn(checks, check) || typeof checks[check] !== 'function')
				throw new FactoryLineError('missing AI validation check ' + check);
			this.scripts.set(step.id, scriptFor(step, scriptedAi));
			this.history.set(step.id, []);
		}
	}

	prepare(step: FactoryStep, context: FactoryCallContext) {
		if (step.kind !== 'ai') return;
		const script = this.scripts.get(step.id)!;
		const row = script.turns[context.rungIndex ?? 0];
		if (!row || row.model !== context.rung?.model)
			throw new FactoryLineError('fixture model mismatch');
		const now = this.clock.now();
		const timeout = Math.min(step.ai.timeoutMs, this.options.stepTimeoutMs?.[step.id] ?? Infinity);
		const deadline = this.deadlines.get(context.branchKey) ?? now + timeout;
		this.deadlines.set(context.branchKey, deadline);
		if (now >= deadline) throw new FactoryLineError('AI step timed out');
		admit(step, this.history.get(step.id)!, now, row.costUsd);
		const model = scriptedModel(row, this.clock);
		return {
			costUsd: row.costUsd,
			timeoutMs: deadline - now,
			implementation: (ctx: FactoryStepContext) => this.execute(step, ctx, model, script.prompt)
		};
	}

	private async execute(
		step: FactoryAiStep,
		ctx: FactoryStepContext,
		model: FactoryAiModel,
		prompt: string
	) {
		const { runId, branchKey, rung, inputs, feedback, signal } = ctx;
		const log = (call?: FactoryAiToolCall) =>
			this.options.scriptedAi!.log({ mode: 'MOCK', runId, branchKey, model: rung!.model, call });
		log();
		for await (const event of model.session({ rung: rung!, prompt, inputs, feedback, signal })) {
			signal.throwIfAborted();
			if ('call' in event) {
				await ctx.actions.request(event.call);
				log(event.call);
				continue;
			}
			const { costUsd, output, error } = event.reply;
			if (error) return { costUsd, failure: error };
			const check = this.options.checks![step.ai.validationCheck.name];
			const verdict = await check(globalThis.structuredClone(output!));
			return verdict === true ? { costUsd, output } : { costUsd, failure: verdict };
		}
		throw new FactoryLineError('incomplete AI session');
	}
}
