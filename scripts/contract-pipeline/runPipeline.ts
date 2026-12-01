// @harness-uid u_h2cj5iwl23
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { arbitrateChanges } from './arbitrateChanges';
import { checkDraft, uniqueNames } from './checkDraft';
import { draftContracts } from './draftPhase';
import { modelCaller } from './modelCalls';
import { sharedContractPrefix } from './modelPrompts';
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
import { generatedContractTest } from './contractAssertionCases';
import { writtenContracts } from './partialSet';
import { normalizeResponsibility, validateMap } from './validateMap';
import { planContracts } from './planPhase';
import { reviewMap } from './mapReview';
import { publishShapes } from './shapePhase';
import type {
	Draft,
	PipelineAdapters,
	PipelineOptions,
	PipelineRun,
	PipelineScope,
	PlannedModule,
	PublishedShapes
} from './pipeline.types';

export async function runPipeline(
	scope: PipelineScope,
	options: PipelineOptions,
	io: PipelineAdapters
) {
	await beginArtifacts(options, scope);
	const run = pipelineSession(scope, options, io);
	const planned = await planContracts(run, options.feature.goal, Boolean(io.locked));
	const plannedShapes = planned.shapes;
	// A map the checker refuses never reaches the paid Opus review.
	if (!io.locked) validateMap(planned.map, scope);
	const map = io.locked ? planned.map : await reviewMap(run, planned.map, options.out);
	const modules = validateMap(map, scope);
	await saveMap(options.out, map, scope);
	run.record({ event: 'map-checked', modules: modules.length });
	if (io.locked) run.lock = streamLocks(modules, options, run, io.locked);
	const all = await writeContracts(modules, options.feature.goal, run, plannedShapes);
	const { shapes } = all;
	// With keep-going on, a module whose contract could not be written is left out and reported.
	const { modules: written, drafts } = writtenContracts(modules, all.drafts, run.record);
	checkSet(written, drafts, shapes);
	run.record({ event: 'set-checked', contracts: drafts.length });
	options.signal.throwIfAborted();
	await publishTasks(options, written, drafts);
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
	return (unit, draft, review) => {
		const purpose = normalizeResponsibility(draft.contract.responsibility);
		if (purposes.has(purpose)) throw new Error('Duplicate contract purpose: ' + purpose);
		purposes.add(purpose);
		const index = positions.get(unit.id)!;
		const task = lockedTask(unit, draft, options, index);
		publish(
			task,
			review &&
				(async (diagnostic) => {
					const revised = await review(diagnostic);
					if (!revised) return;
					return { ...lockedTask(unit, revised, options, index), id: task.id + '.contract-fix' };
				})
		);
		run.record({ event: 'contract-locked', unit: unit.id });
	};
}

async function writeContracts(
	modules: PlannedModule[],
	goal: string,
	run: PipelineRun,
	plannedShapes?: PublishedShapes
) {
	const peers = incomingBoundaries(modules);
	const shapes = plannedShapes ?? (await publishShapes(peers, [], run));
	await saveShapes(run.out, 1, shapes);
	await setSharedPrefix(run, 1, modules, shapes);
	const decisions = run.lock ? [] : undefined;
	const drafts = await draftContracts({ modules, shapes, decisions }, run);
	const requests = drafts.flatMap((draft, index) =>
		(draft?.requests ?? []).map((request) => ({ ...request, consumer: modules[index].id }))
	);
	if (!requests.length) return { drafts, shapes };

	const revised = await arbitrateChanges(goal, { requests, shapes, peers }, run);
	await saveShapes(run.out, 2, revised.shapes);
	await setSharedPrefix(run, 2, modules, revised.shapes);
	const final = await draftContracts({ modules, ...revised }, run);
	return { drafts: final, shapes: revised.shapes };
}

async function setSharedPrefix(
	run: PipelineRun,
	round: number,
	modules: PlannedModule[],
	shapes: PublishedShapes
) {
	const file = join(run.out, `contract-prefix.${round}.txt`);
	await writeFile(file, sharedContractPrefix(modules, shapes), { flag: 'wx', mode: 0o600 });
	run.setSharedPrompt(file);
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
	const cache = new Map<string, Promise<void>>();
	let prefix: string | undefined;
	return {
		scope,
		assertionUnits: new Set(
			Object.entries(options.verificationFiles ?? {})
				.filter(([, files]) => generatedContractTest(files))
				.map(([id]) => id)
		),
		reviewSessions: new Map(),
		reviewTurns: new Map(),
		writerPriority: (id) => options.writerPriority?.[id] ?? 0,
		writerEffort: (index) =>
			options.compareWriterEffort
				? index % 2
					? 'medium'
					: 'low'
				: (options.writerEffort ?? 'low'),
		setSharedPrompt(file) {
			prefix = file;
			cache.clear();
		},
		call: modelCaller(scope.units.length, {
			options,
			io,
			record,
			prefix: () => prefix,
			cache
		}),
		peer,
		record,
		parallel: options.parallel,
		out: options.out,
		schedule: pipelinePool(options.parallel)
	};
}
