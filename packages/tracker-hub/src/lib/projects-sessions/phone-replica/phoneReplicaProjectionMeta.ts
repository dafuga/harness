import type {
	PhoneReplicaAskOption,
	PhoneTrackerRow,
	StoredPhoneItem,
	TrackerStage
} from './phoneReplica.types';
import { clockTime, excerptText, sha256Hex } from './phoneReplicaSanitize';

const planningStages: readonly TrackerStage[] = ['idea', 'detail', 'design', 'build'];
const promotionStages = ['detail', 'design', 'build'] as const;
const personalNames = new Set(['personal', 'life', 'home', 'family', 'health', 'errands']);
const pingPattern =
	/^(?:watchdog\b|idle session\b|session idle\b|run stalled\b|needs check-in\b|for chief of staff:)/i;
const privateNotePattern = /^(?:for chief of staff:|blocked:\s*waiting on daniel\b)/i;

export function isPrivateReviewNote(text: string): boolean {
	return privateNotePattern.test(text);
}

export function isPersonalAgent(agent: unknown): boolean {
	if (typeof agent !== 'string') return false;
	const name = agent.trim().toLowerCase();
	return personalNames.has(name) || /^personal[-_ ]/.test(name);
}

export function readFlagState(item: StoredPhoneItem): {
	needsDaniel: number;
	resolved: number;
	question: string | null;
	options: string | null;
	confirm: string | null;
} {
	const { state } = item;
	const needsDaniel = state.needs_daniel ? 1 : 0;
	const rawResolved = state.resolved ? 1 : 0;
	const resolved = state.chief_answer == null ? rawResolved : 0;
	const question =
		typeof state.question === 'string' && state.question.length <= 16384 ? state.question : null;
	const options =
		typeof state.options === 'string' && state.options.length <= 4096 ? state.options : null;
	const confirm = typeof state.confirm === 'string' && state.confirm ? state.confirm : null;
	return { needsDaniel, resolved, question, options, confirm };
}

export function computeAttentionRevision(item: StoredPhoneItem): Promise<string> {
	const { clocks, state } = item;
	const flag = readFlagState(item);
	const attentionClock = JSON.stringify([
		clocks.question ?? null,
		clocks.needs_daniel ?? null,
		clocks.resolved ?? null,
		clocks.answered_at ?? null,
		clocks.answer ?? null
	]);
	const payload: unknown[] = [
		attentionClock,
		flag.question,
		flag.needsDaniel,
		flag.resolved,
		...(flag.options ? [flag.options] : []),
		...(typeof state.attachments === 'string' && state.attachments ? [state.attachments] : [])
	];
	return sha256Hex(JSON.stringify(payload));
}

export function projectFlag(item: StoredPhoneItem): PhoneTrackerRow['flag'] {
	const flag = readFlagState(item);
	if (!flag.needsDaniel && !flag.resolved) return null;
	const flagClock = item.clocks.question ?? item.clocks.needs_daniel ?? null;
	const base = {
		state: (flag.resolved ? 'resolved' : 'open') as 'open' | 'resolved',
		at: clockTime(flagClock),
		question: excerptText(flag.question, 512)
	};
	if (isPersonalAgent(item.state.agent) || !isStructuredAsk(item, flag)) return base;
	const options = parseAskOptions(flag.options);
	return {
		...base,
		options: options.map(({ label, effect, recommended }) => ({
			label: excerptText(label, 80),
			effect: excerptText(effect, 400),
			...(recommended ? { recommended: true as const } : {})
		})),
		...(flag.confirm ? { confirm: flag.confirm } : {})
	};
}

export function projectPlanning(state: Record<string, unknown>): {
	stage: TrackerStage;
	planning: PhoneTrackerRow['planning'];
} {
	const artifacts: Partial<Record<TrackerStage, Record<string, unknown>>> = {};
	for (const stage of planningStages) {
		const raw = state[`planning_artifact_${stage}`];
		const parsed = parseJsonRecord(raw);
		if (parsed) artifacts[stage] = parsed;
	}
	const promotions: PhoneTrackerRow['planning']['promotions'] = [];
	for (const stage of promotionStages) {
		const parsed = parseJsonRecord(state[`planning_promotion_${stage}`]);
		if (parsed && typeof parsed.by === 'string' && typeof parsed.at === 'string') {
			promotions.push({ stage, by: excerptText(parsed.by, 80), at: parsed.at });
		}
	}
	return { stage: resolvePlanningStage(state), planning: { artifacts, promotions } };
}

function resolvePlanningStage(state: Record<string, unknown>): TrackerStage {
	if (state.planning_promotion_build != null) return 'build';
	if (state.planning_promotion_design != null) return 'design';
	if (state.planning_promotion_detail != null) return 'detail';
	return 'idea';
}

function isStructuredAsk(item: StoredPhoneItem, flag: ReturnType<typeof readFlagState>): boolean {
	if (!flag.needsDaniel || flag.resolved || item.state.status === 'ignored') return false;
	if (!flag.question?.trim() || pingPattern.test(flag.question)) return false;
	const list = parseAskOptions(flag.options);
	if (list.length < 2 || list.length > 4) return false;
	return list.filter((option) => option.recommended === true).length === 1;
}

export function parseAskOptions(raw: string | null): PhoneReplicaAskOption[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isAskOptionRecord).map((option) => ({
			label: String(option.label).trim(),
			effect: typeof option.effect === 'string' ? option.effect.trim() : '',
			...(option.recommended === true ? { recommended: true as const } : {})
		}));
	} catch {
		return [];
	}
}

function isAskOptionRecord(value: unknown): value is Record<string, unknown> {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as Record<string, unknown>).label === 'string' &&
		Boolean(String((value as Record<string, unknown>).label).trim())
	);
}

function parseJsonRecord(value: unknown): Record<string, unknown> | null {
	if (typeof value !== 'string') return null;
	try {
		const parsed: unknown = JSON.parse(value);
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}
