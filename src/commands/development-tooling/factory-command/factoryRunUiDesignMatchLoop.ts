// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import { readAndVerifyReferenceCrops } from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type { ReferenceCropsManifest } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import {
	collectTargetsWithCrops,
	compareTargetCrops,
	DEFAULT_DESIGN_MATCH_MAX_ROUNDS,
	DEFAULT_DESIGN_MATCH_TARGET,
	resolveDesignMatchConfig,
	resolveDesignMatchPlanDir,
	resolveTrackerItem,
	type TargetWithCrops
} from './factoryRunUiDesignMatchConfig';
import type {
	DesignMatchCandidateRenderer,
	DesignMatchLoopConfig,
	DesignMatchPartReport,
	DesignMatchRoundRecord
} from './factoryRunUiDesignDiff.types';
import {
	buildDesignMatchFeedback,
	defaultTrackerNoteWriter,
	formatDesignMatchFinalNote,
	formatDesignMatchRoundNote,
	persistDesignMatchReports,
	summarizeDesignMatchRound,
	type TrackerNoteWriter
} from './factoryRunUiDesignMatchStore';
import { LocalWarmBrowserSession, renderCandidateOnWarmPool } from './factoryRunUiWarmPool';

export { DEFAULT_DESIGN_MATCH_MAX_ROUNDS, DEFAULT_DESIGN_MATCH_TARGET, resolveDesignMatchConfig };

type RerunCodePartFn = (
	lockedRung?: FactoryAiLadderRung
) => Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }>;

export interface RunDesignMatchLoopParams {
	root: string;
	outDir: string;
	mock: boolean;
	bag: FactoryJsonRecord;
	initialReceipt: FactoryRunStepReceipt;
	defaultModel: string;
	defaultEffort?: string;
	rerunCodePart: RerunCodePartFn;
	renderer?: DesignMatchCandidateRenderer;
	trackerWriter?: TrackerNoteWriter;
}

interface PartLoopEnv {
	params: RunDesignMatchLoopParams;
	cfg: DesignMatchLoopConfig;
	planDir: string;
	manifest: ReferenceCropsManifest;
	lockedRung: FactoryAiLadderRung;
	item?: string;
	noteWriter?: TrackerNoteWriter;
	fallbackBrowser: LocalWarmBrowserSession;
}

function renderForTarget(env: PartLoopEnv, target: TargetWithCrops, uiPartCode: string) {
	const req = {
		root: env.params.root,
		part: target.part,
		target: target.target,
		uiPartCode,
		referenceCrops: target.referenceCrops,
		outDir: env.params.outDir,
		bag: env.params.bag
	};
	if (!env.params.renderer) return renderCandidateOnWarmPool(req, env.fallbackBrowser);
	const prepared = (env.params.bag['prepared-targets'] as Record<string, unknown>[]) ?? [];
	return env.params.renderer({ ...req, preparedTargets: prepared });
}

async function evaluateRound(
	env: PartLoopEnv,
	target: TargetWithCrops,
	roundNum: number
): Promise<{ roundRecord: DesignMatchRoundRecord; uiPartCode: string }> {
	const roundStart = performance.now();
	const startedAt = new Date().toISOString();
	const uiPartCode = String(env.params.bag['ui-part-code'] ?? '');
	const rendered = await renderForTarget(env, target, uiPartCode);
	const shotMap = new Map(
		rendered.shots.map((s) => [s.cropId, { bytes: s.bytes, domTexts: s.domTexts }])
	);
	const diffDir = join(env.params.outDir, 'design-match', target.part, `round-${roundNum}`);
	const crops = compareTargetCrops({
		planDir: env.planDir,
		manifest: env.manifest,
		target,
		shots: shotMap,
		approvals: env.cfg.toleranceApprovals,
		diffDir
	});
	const { matchPercent, targetMet, summary } = summarizeDesignMatchRound(crops);
	return {
		uiPartCode,
		roundRecord: {
			round: roundNum,
			model: env.lockedRung.model,
			effort: env.lockedRung.effort,
			matchPercent,
			targetPercent: target.targetPercent,
			targetMet,
			elapsedMs: Math.round(performance.now() - roundStart),
			startedAt,
			completedAt: new Date().toISOString(),
			summary,
			codeSha256: createHash('sha256').update(uiPartCode).digest('hex'),
			renderedVia: rendered.renderedVia,
			crops
		}
	};
}

function noteTracker(env: PartLoopEnv, text: string): number {
	return env.item && env.noteWriter?.(env.item, text) ? 1 : 0;
}

function finalizePartReport(
	env: PartLoopEnv,
	target: TargetWithCrops,
	meta: { status: DesignMatchPartReport['status']; started: number; notes: number },
	rounds: DesignMatchRoundRecord[]
): DesignMatchPartReport {
	const report: DesignMatchPartReport = {
		part: target.part,
		target: target.target,
		model: env.lockedRung.model,
		effort: env.lockedRung.effort,
		targetPercent: target.targetPercent,
		maxRounds: env.cfg.maxRounds,
		status: meta.status,
		finalMatchPercent: rounds[rounds.length - 1]?.matchPercent ?? 0,
		totalElapsedMs: Math.round(performance.now() - meta.started),
		recordedAt: new Date().toISOString(),
		...(env.item ? { trackerItem: env.item, trackerNotesRecorded: meta.notes } : {}),
		rounds
	};
	const finalSent = noteTracker(env, formatDesignMatchFinalNote(report));
	if (finalSent) report.trackerNotesRecorded = (report.trackerNotesRecorded ?? 0) + 1;
	return report;
}

async function runSinglePartLoop(
	env: PartLoopEnv,
	target: TargetWithCrops
): Promise<DesignMatchPartReport> {
	const rounds: DesignMatchRoundRecord[] = [];
	const started = performance.now();
	let notes = 0;
	let status: DesignMatchPartReport['status'] = 'max-rounds-reached';
	for (let roundNum = 1; roundNum <= env.cfg.maxRounds; roundNum++) {
		const { roundRecord, uiPartCode } = await evaluateRound(env, target, roundNum);
		rounds.push(roundRecord);
		notes += noteTracker(
			env,
			formatDesignMatchRoundNote(target.part, roundRecord, env.cfg.maxRounds)
		);
		if (roundRecord.targetMet) {
			status = 'matched';
			break;
		}
		if (roundNum >= env.cfg.maxRounds) break;
		env.params.bag.designMatchFeedback = buildDesignMatchFeedback(
			target,
			roundRecord,
			env.cfg.maxRounds,
			uiPartCode
		);
		const next = await env.params.rerunCodePart(env.lockedRung);
		if (next.receipt.status === 'failed') {
			status = 'error';
			break;
		}
	}
	delete env.params.bag.designMatchFeedback;
	return finalizePartReport(env, target, { status, started, notes }, rounds);
}

function buildLoopEnv(
	params: RunDesignMatchLoopParams,
	cfg: DesignMatchLoopConfig,
	planDir: string
): PartLoopEnv {
	const manifest = readAndVerifyReferenceCrops(planDir, { requireApproved: true });
	const effort = (params.initialReceipt.passedRung?.effort ??
		params.defaultEffort ??
		'medium') as FactoryAiLadderRung['effort'];
	return {
		params,
		cfg,
		planDir,
		manifest,
		lockedRung: { model: params.initialReceipt.passedRung?.model ?? params.defaultModel, effort },
		item: resolveTrackerItem(params.bag),
		noteWriter: params.mock
			? undefined
			: (params.trackerWriter ?? defaultTrackerNoteWriter(params.root)),
		fallbackBrowser: new LocalWarmBrowserSession()
	};
}

/** Iterates candidate UI code with the active build model until target % or max rounds. */
export async function runBuildDesignMatchLoop(
	params: RunDesignMatchLoopParams
): Promise<DesignMatchPartReport[] | undefined> {
	const cfg = resolveDesignMatchConfig(params.bag);
	const targets = collectTargetsWithCrops(params.bag, cfg);
	if (!targets.length || (params.mock && !params.renderer)) return undefined;
	const planDir = resolveDesignMatchPlanDir(params.root, params.bag, cfg);
	if (!planDir) return undefined;
	const env = buildLoopEnv(params, cfg, planDir);
	const reports: DesignMatchPartReport[] = [];
	try {
		for (const target of targets) reports.push(await runSinglePartLoop(env, target));
	} finally {
		delete params.bag.designMatchFeedback;
		await env.fallbackBrowser.close();
	}
	persistDesignMatchReports(params.root, params.outDir, reports);
	params.bag['design-match-report'] = reports;
	return reports;
}
