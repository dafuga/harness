// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import { arbitrateChanges } from './arbitrateChanges';
import { checkDraft, uniqueNames } from './checkDraft';
import { draftContracts, spotCount } from './draftPhase';
import { expectedModel, matchesModel } from './liveAdapters';
import { moduleMapSchema } from './pipelineSchemas';
import { planPrompt } from './modelPrompts';
import { connectionUses, incomingBoundaries } from './peerHandoffs';
import { pipelinePool } from './pipelinePool';
import {
	appendEvent,
	beginArtifacts,
	lockedTask,
	publishTasks,
	saveMap,
	saveShapes
} from './pipelineArtifacts';
import { normalizeResponsibility, retainExternalBoundaries, validateMap } from './validateMap';
import { publishShapes } from './shapePhase';
import type {
	Draft,
	PipelineAdapters,
	PipelineOptions,
	PipelineRun,
	PipelineScope,
	PlannedModule,
	PublishedShapes,
	Stage
} from './pipeline.types';

export async function runPipeline(
	scope: PipelineScope,
	options: PipelineOptions,
	io: PipelineAdapters
) {
	await beginArtifacts(options, scope);
	const run = pipelineSession(scope, options, io);
	const planned = await run.call('plan', moduleMapSchema, planPrompt(scope, options.feature.goal));
	const map = retainExternalBoundaries(planned, scope, Boolean(io.locked));
	const modules = validateMap(map, scope);
	await saveMap(options.out, map, scope);
	run.record({ event: 'map-checked', modules: modules.length });
	if (io.locked) run.lock = streamLocks(modules, options, run, io.locked);
	const { drafts, shapes } = await writeContracts(modules, options.feature.goal, run);
	checkSet(modules, drafts, shapes);
	run.record({ event: 'set-checked', contracts: drafts.length });
	options.signal.throwIfAborted();
	await publishTasks(options, modules, drafts);
	run.record({ event: 'published', tasks: drafts.length });
}

function streamLocks(
	modules: PlannedModule[],
	options: PipelineOptions,
	run: PipelineRun,
	publish: NonNullable<PipelineAdapters['locked']>
): NonNullable<PipelineRun['lock']> {
	const positions = new Map(modules.map(({ id }, index) => [id, index]));
	const purposes = new Set<string>();
	return (unit, draft) => {
		const purpose = normalizeResponsibility(draft.contract.responsibility);
		if (purposes.has(purpose)) throw new Error('Duplicate contract purpose: ' + purpose);
		purposes.add(purpose);
		publish(lockedTask(unit, draft, options, positions.get(unit.id)!));
		run.record({ event: 'contract-locked', unit: unit.id });
	};
}

async function writeContracts(modules: PlannedModule[], goal: string, run: PipelineRun) {
	const peers = incomingBoundaries(modules);
	const shapes = await publishShapes(peers, [], run);
	await saveShapes(run.out, 1, shapes);
	const decisions = run.lock ? [] : undefined;
	const drafts = await draftContracts({ modules, shapes, decisions }, run);
	const requests = drafts.flatMap((draft, index) =>
		draft.requests.map((request) => ({ ...request, consumer: modules[index].id }))
	);
	if (!requests.length) return { drafts, shapes };

	const revised = await arbitrateChanges(goal, { requests, shapes, peers }, run);
	await saveShapes(run.out, 2, revised.shapes);
	const final = await draftContracts({ modules, ...revised }, run);
	return { drafts: final, shapes: revised.shapes };
}

function checkSet(modules: PlannedModule[], drafts: Draft[], shapes: PublishedShapes) {
	if (modules.length !== drafts.length)
		throw new Error('Locked set must cover the module map exactly.');
	uniqueNames(
		drafts.map(({ contract }) => normalizeResponsibility(contract.responsibility)),
		'contract purpose'
	);
	for (const [index, unit] of modules.entries()) {
		checkDraft(drafts[index], {
			unit,
			provides: shapes.get(unit.id) ?? [],
			uses: connectionUses(unit, shapes),
			decisions: [],
			canRequestChanges: false
		});
	}
}

function pipelineSession(
	scope: PipelineScope,
	options: PipelineOptions,
	io: PipelineAdapters
): PipelineRun {
	const started = performance.now();
	const record = (event: object) =>
		appendEvent(options.out, {
			elapsedMs: Math.round(performance.now() - started),
			...event
		});
	const peer = async (from: string, to: string, boundary: string, message: string) => {
		const line = `Contract ${options.feature.id}: ${from} → ${to} [${boundary}] ${message}`;
		await io.peer(options.item, line, options.signal);
		record({ event: 'peer', from, to, interface: boundary, message });
		io.report(line);
	};
	return {
		scope,
		call: modelCaller(scope.units.length, options, io, record),
		peer,
		record,
		parallel: options.parallel,
		out: options.out,
		schedule: pipelinePool(options.parallel)
	};
}

function modelCaller(
	units: number,
	options: PipelineOptions,
	io: PipelineAdapters,
	record: PipelineRun['record']
): PipelineRun['call'] {
	const budget = callBudget(options.budget, units);
	return async <T>(
		stage: Stage,
		schema: z.ZodType<T>,
		prompt: string,
		unit?: string,
		unitCount = 1
	) => {
		options.signal.throwIfAborted();
		const begin = performance.now();
		record({ event: 'start', stage, unit, unitCount, model: expectedModel(stage) });
		io.report(`${stage} ${unit ?? options.feature.id} · ${expectedModel(stage)}`);
		const weight = stage === 'plan' || stage === 'arbitrate' ? units : unitCount;
		const result = await io.model({
			stage,
			schema,
			prompt,
			unit,
			budget: budget * weight,
			signal: options.signal
		});
		if (!matchesModel(result.model, expectedModel(stage)))
			throw new Error('Unexpected model for ' + stage);
		record({
			event: 'finish',
			stage,
			unit,
			unitCount,
			model: result.model,
			costUsd: result.costUsd,
			usage: result.usage,
			durationMs: Math.round(performance.now() - begin)
		});
		return schema.parse(result.data);
	};
}

function callBudget(total: number, units: number) {
	// Two passes, each with a shape and writer attempt plus one correction per unit,
	// and a spot sample with up to two writer attempts and a repeat review per sampled draft.
	// Planning and optional arbitration each use one scope-weighted call.
	return total / (10 * units + 14 * spotCount(units));
}
