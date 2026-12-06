import { parseUnpinned } from './fixedTaskRoute';
import { trackerTaskType } from './trackerTaskType';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	TrackerAbArmConfig,
	TrackerAbPick,
	TrackerAbRoutingConfig,
	TrackerTaskDifficulty
} from './trackerAbRouting.types';

const EASY_TITLE_PATTERNS = [
	/\bcheck:/i,
	/\btriage\b/i,
	/\bcommand fix\b/i,
	/\bland\b.*\bpr\b/i,
	/\blanding\b/i,
	/\bstatus\b/i,
	/\bdigest\b/i,
	/\btypo\b/i
];

const HARD_TITLE_PATTERNS = [
	/\brefactor\b/i,
	/\barchitect/i,
	/\bscorecard\b/i,
	/\bauto-escalat/i,
	/\bscheduler\b/i,
	/\bdistributed\b/i,
	/\bbuild page\b/i,
	/\bmigrat/i
];

/** Extract the latest AB arm tag (e.g. `AB: neon-medium`) from freeform notes or brief text. */
export function extractLatestAbTag(text: string | null | undefined): string | null {
	if (!text) return null;
	const matches = [...text.matchAll(/\bAB:\s*([a-z0-9][a-z0-9._-]*)/gi)];
	return matches.length ? matches[matches.length - 1][1].toLowerCase() : null;
}

function isEasyKindOrTitle(kind: string | null | undefined, title: string): boolean {
	return (
		kind === 'triage' ||
		kind === 'reminder' ||
		EASY_TITLE_PATTERNS.some((pattern) => pattern.test(title))
	);
}

/** Classify whether an item is an easy or hard task for A/B routing. */
export function classifyTaskDifficulty(item: {
	title?: string | null;
	kind?: string | null;
	task_type?: string | null;
	brief?: string | null;
}): TrackerTaskDifficulty {
	const declared = (item.task_type ?? '').trim().toLowerCase();
	if (declared === 'hard' || declared === 'easy') return declared;
	if (trackerTaskType(item) === 'hard') return 'hard';
	const title = item.title ?? '';
	if (HARD_TITLE_PATTERNS.some((pattern) => pattern.test(title))) return 'hard';
	if (isEasyKindOrTitle(item.kind, title)) return 'easy';
	return item.kind === 'feature' ? 'hard' : 'easy';
}

function findTaggedArm(
	tag: string,
	config: TrackerAbRoutingConfig
): TrackerAbArmConfig | undefined {
	const candidates = [...(config.easyArm ? [config.easyArm] : []), ...(config.hardArms ?? [])];
	return candidates.find((entry) => entry.arm.toLowerCase() === tag);
}

function pickBalancedArm(
	arms: readonly TrackerAbArmConfig[],
	counts: Readonly<Record<string, number>>
): TrackerAbArmConfig {
	let best = arms[0];
	let bestCount = counts[best.arm] ?? 0;
	for (let i = 1; i < arms.length; i++) {
		const candidate = arms[i];
		const count = counts[candidate.arm] ?? 0;
		if (count < bestCount) {
			best = candidate;
			bestCount = count;
		}
	}
	return best;
}

function toAbPick(
	entry: TrackerAbArmConfig,
	ladder: TrackerModelRung[],
	difficulty: TrackerTaskDifficulty,
	reason: string
): TrackerAbPick {
	return { rung: parseUnpinned(entry.model, ladder), arm: entry.arm, difficulty, reason };
}

function pickHardArm(
	ladder: TrackerModelRung[],
	hardArms: readonly TrackerAbArmConfig[] | undefined,
	armCounts: Readonly<Record<string, number>>
): TrackerAbPick | undefined {
	if (!hardArms?.length) return undefined;
	const chosen = pickBalancedArm(hardArms, armCounts);
	return toAbPick(
		chosen,
		ladder,
		'hard',
		`AB hard balance (${chosen.arm}, count=${armCounts[chosen.arm] ?? 0})`
	);
}

/** Select an A/B routing arm from tracker config, balancing hard tasks 50/50 by count. */
export function pickAbRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	config: TrackerAbRoutingConfig | undefined,
	armCounts: Readonly<Record<string, number>> = {}
): TrackerAbPick | undefined {
	if (!config?.enabled) return undefined;
	const difficulty = classifyTaskDifficulty(item);
	const tag = extractLatestAbTag(item.brief);
	const tagged = tag ? findTaggedArm(tag, config) : undefined;
	if (tagged) return toAbPick(tagged, ladder, difficulty, `AB tag (${tagged.arm})`);
	if (difficulty === 'easy') {
		return config.easyArm
			? toAbPick(config.easyArm, ladder, difficulty, `AB easy route (${config.easyArm.arm})`)
			: undefined;
	}
	return pickHardArm(ladder, config.hardArms, armCounts);
}
