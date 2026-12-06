import { classifyTaskDifficulty, extractLatestAbTag } from './trackerAbRouting';
import type { TrackerTaskDifficulty } from './trackerAbRouting.types';
import type {
	CollectRunSignalsInput,
	ModelRunSignal,
	RawTranscriptTokens,
	ScorecardTaskKind,
	SignalTokenCounts,
	TrackerSignalItemInput,
	TrackerSignalRunInput
} from './modelRunSignals.types';

/** Classify a run/item into one of the five scorecard task kinds. */
export function classifyScorecardKind(
	title: string | null | undefined,
	kind: string | null | undefined
): ScorecardTaskKind {
	const text = `${title ?? ''} ${kind ?? ''}`.toLowerCase();
	if (/\bcommand[\s-]?fix\b|fix command/.test(text)) return 'command-fix';
	if (/\bcheck:|independent check|\btriage\b/.test(text)) return 'check';
	if (/\bland(ing)?\b|\bmerge\b|\bpr\b/.test(text)) return 'landing';
	if (/\bwayfinder\b|\bmap\b/.test(text)) return 'map';
	return 'other';
}

/** Build a canonical `model:effort` key for grouping and quota regression. */
export function canonicalModelKey(model: string, effort: string | null | undefined): string {
	return effort ? `${model}:${effort}` : model;
}

function inferAbArmFromModel(model: string, effort: string | null | undefined): string | null {
	const m = model.toLowerCase();
	const e = (effort ?? '').toLowerCase();
	if (m.includes('neon') && e) return `neon-${e}`;
	if (m.includes('hydrogen') && e) return `hydrogen-${e}`;
	return null;
}

function detectFirstTryPass(
	run: TrackerSignalRunInput,
	item: TrackerSignalItemInput | undefined
): boolean | null {
	if (run.first_try_pass !== undefined && run.first_try_pass !== null) {
		return Boolean(run.first_try_pass);
	}
	const combined = (item?.notes_log ?? []).map((n) => n.text).join('\n');
	if (!/independent check:\s*pass|check\s+pass\b/i.test(combined)) return null;
	return !/fix round|independent check:\s*fail|checker verdict\s*fail/i.test(combined);
}

function resolveRunTokens(
	run: TrackerSignalRunInput,
	transcript?: RawTranscriptTokens
): SignalTokenCounts {
	const hasRunTokens =
		run.input_tokens != null ||
		run.output_tokens != null ||
		run.cache_read_tokens != null ||
		run.cache_write_tokens != null;
	if (hasRunTokens) {
		const input = run.input_tokens ?? 0;
		const output = run.output_tokens ?? 0;
		const cacheRead = run.cache_read_tokens ?? 0;
		const cacheWrite = run.cache_write_tokens ?? 0;
		return {
			input,
			output,
			cacheRead,
			cacheWrite,
			total: input + output + cacheRead + cacheWrite,
			source: 'run'
		};
	}
	if (!transcript) {
		return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, source: 'none' };
	}
	const total = transcript.input + transcript.output + transcript.cacheRead + transcript.cacheWrite;
	return { ...transcript, total, source: 'transcript' };
}

function computeIdleMs(run: TrackerSignalRunInput, queuedAt: number, now: number): number | null {
	if (run.state !== 'running' && run.state !== 'verifying') return null;
	return Math.max(0, now - (run.activity_at ?? run.started_at ?? queuedAt));
}

function computeRunTiming(run: TrackerSignalRunInput, firstLaunchAt: number, now: number) {
	const queuedAt = run.queued_at ?? run.started_at ?? now;
	const activeMs =
		run.active_ms ??
		(run.started_at != null ? Math.max(0, (run.ended_at ?? now) - run.started_at) : null);
	const waitingMs =
		run.waiting_ms ?? (run.started_at != null ? Math.max(0, run.started_at - queuedAt) : null);
	const timeToDoneMs =
		run.outcome === 'done' && run.ended_at != null
			? Math.max(0, run.ended_at - firstLaunchAt)
			: null;
	return { queuedAt, activeMs, waitingMs, timeToDoneMs, idleMs: computeIdleMs(run, queuedAt, now) };
}

function resolveTranscript(
	run: TrackerSignalRunInput,
	map: ReadonlyMap<string, RawTranscriptTokens> | undefined
): RawTranscriptTokens | undefined {
	if (!map) return undefined;
	return (
		map.get(`${run.item_id}:${run.id}`) ??
		(run.session_id ? map.get(run.session_id) : undefined) ??
		map.get(run.item_id)
	);
}

function pickText(
	primary: string | null | undefined,
	fallback: string | null | undefined
): string | undefined {
	return primary ?? fallback ?? undefined;
}

function resolveDifficulty(
	run: TrackerSignalRunInput,
	item: TrackerSignalItemInput | undefined,
	notesText: string
): TrackerTaskDifficulty {
	if (run.task_difficulty === 'easy' || run.task_difficulty === 'hard') return run.task_difficulty;
	return classifyTaskDifficulty({
		title: pickText(item?.title, run.session_name) ?? '',
		kind: pickText(item?.kind, run.kind),
		task_type: pickText(item?.task_type, run.task_type),
		brief: notesText
	});
}

function resolveEstQuota(
	run: TrackerSignalRunInput,
	tokens: SignalTokenCounts,
	weight: number | undefined
): number | null {
	if (run.est_quota_pct != null) return run.est_quota_pct;
	return weight !== undefined && tokens.total > 0 ? (tokens.total / 1_000_000) * weight : null;
}

interface ItemIndex {
	itemsById: Map<string, TrackerSignalItemInput>;
	firstLaunchByItem: Map<string, number>;
	notDoneByItem: Map<string, number>;
}

function buildItemIndex(input: CollectRunSignalsInput, now: number): ItemIndex {
	const itemsById = new Map((input.items ?? []).map((item) => [item.id, item]));
	const firstLaunchByItem = new Map<string, number>();
	const notDoneByItem = new Map<string, number>();
	for (const run of input.runs) {
		const queuedAt = run.queued_at ?? run.started_at ?? now;
		const prev = firstLaunchByItem.get(run.item_id);
		if (prev === undefined || queuedAt < prev) firstLaunchByItem.set(run.item_id, queuedAt);
		if (run.state === 'finished' && run.outcome !== 'done') {
			notDoneByItem.set(run.item_id, (notDoneByItem.get(run.item_id) ?? 0) + 1);
		}
	}
	return { itemsById, firstLaunchByItem, notDoneByItem };
}

function baseRunFields(run: TrackerSignalRunInput) {
	return {
		runId: run.id,
		node: run.node ?? 'local',
		itemId: run.item_id,
		attempt: run.attempt ?? 1,
		model: run.model,
		effort: run.effort ?? null,
		rung: run.rung ?? run.model,
		costUsd: run.cost_usd ?? null,
		state: run.state,
		outcome: run.outcome ?? null,
		startedAt: run.started_at ?? null,
		endedAt: run.ended_at ?? null,
		escalatedFrom: run.escalated_from ?? null
	};
}

function resolveAbArm(run: TrackerSignalRunInput, notesText: string): string | null {
	return run.ab_arm ?? extractLatestAbTag(notesText) ?? inferAbArmFromModel(run.model, run.effort);
}

function toRunSignal(
	run: TrackerSignalRunInput,
	input: CollectRunSignalsInput,
	index: ItemIndex,
	now: number
): ModelRunSignal {
	const item = index.itemsById.get(run.item_id);
	const notesText = (item?.notes_log ?? []).map((n) => n.text).join('\n');
	const modelKey = canonicalModelKey(run.model, run.effort);
	const tokens = resolveRunTokens(run, resolveTranscript(run, input.transcriptTokensByRun));
	const firstLaunch = index.firstLaunchByItem.get(run.item_id) ?? run.queued_at ?? now;
	return {
		...baseRunFields(run),
		modelKey,
		difficulty: resolveDifficulty(run, item, notesText),
		taskKind: classifyScorecardKind(
			pickText(item?.title, run.session_name),
			pickText(item?.kind, run.kind)
		),
		abArm: resolveAbArm(run, notesText),
		tokens,
		estQuotaPct: resolveEstQuota(run, tokens, input.quotaWeights?.[modelKey]),
		firstTryPass: detectFirstTryPass(run, item),
		...computeRunTiming(run, firstLaunch, now),
		notDoneRunCount: index.notDoneByItem.get(run.item_id) ?? 0
	};
}

/** Collect structured per-run signals shared by the model scorecard and auto-escalation. */
export function collectRunSignals(input: CollectRunSignalsInput): ModelRunSignal[] {
	const now = input.now ?? Date.now();
	const index = buildItemIndex(input, now);
	return input.runs.map((run) => toRunSignal(run, input, index, now));
}
