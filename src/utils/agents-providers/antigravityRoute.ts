// @harness-uid u_gs5pnxnxt4
import { classifyTrackerTask, trackerTaskRoute } from './classifyTrackerTask';
import type {
	TrackerModelItem,
	TrackerTaskKind,
	TrackerTaskType
} from './classifyTrackerTask.types';
import { parseUnpinned } from './fixedTaskRoute';
import { isAntigravityClaude, parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerAllowanceOrder } from './pickTrackerModel.types';
import { hasExplicitModel } from './trackerExplicitModel';
import { trackerTaskType } from './trackerTaskType';

const chiefOfStaff = /^\W*chief of staff\b/i;

/**
 * model-status.md (4 Dec 17:3x): every new launch runs Opus through Antigravity, except Haiku
 * module builds, Terra computer use and the Chief of Staff.
 */
export function antigravityTask(item: TrackerModelItem, type: TrackerTaskType): boolean {
	return type !== 'module-job' && type !== 'computer-use' && !exempt(item);
}

function exempt(item: TrackerModelItem) {
	return trackerTaskRoute(item) === 'computer-use' || chiefOfStaff.test(item.title ?? '');
}

/**
 * Medium by default, high for hard, coordinator and deploy work, low for trivial lookups: work
 * typed simple on the item, or inferred light work that is neither docs nor tests.
 */
export function antigravityEffort(item: TrackerModelItem, type: TrackerTaskType): string {
	if (type === 'simple' && (item.task_type === 'simple' || !docsOrTests(item))) return 'low';
	if (['hard', 'coordinator', 'deploy'].includes(type) || deployWork(item, type)) return 'high';
	return 'medium';
}

function docsOrTests(item: TrackerModelItem) {
	return ['docs', 'test'].includes(classifyTrackerTask(item));
}

/** Deploys never take Codex. */
export function deployWork(item: TrackerModelItem, type: TrackerTaskType): boolean {
	return type === 'deploy' || trackerTaskRoute(item) === 'live-deploy';
}

export function antigravityModel(
	name: 'opus' | 'sonnet',
	effort: string,
	ladder: TrackerModelRung[]
): TrackerModelRung {
	return parseUnpinned(`antigravity-claude-${name}-5-5:${effort}`, ladder);
}

/** Claude keeps its model on Antigravity, which has no Sonnet high: that becomes Opus medium. */
function claudeOnAntigravity(
	{ model, effort = 'medium' }: TrackerModelRung,
	ladder: TrackerModelRung[]
) {
	const offered = effort === 'low' || effort === 'medium';
	if (model === 'claude-sonnet-5-5')
		return offered
			? antigravityModel('sonnet', effort, ladder)
			: antigravityModel('opus', 'medium', ladder);
	if (model === 'claude-opus-5-5')
		return antigravityModel('opus', offered ? effort : 'high', ladder);
	return undefined;
}

/**
 * The Antigravity model for a pin, or undefined when the pin keeps its provider. Codex and Gemini
 * pins become Opus unless named with --model. Haiku, Fable, Terra and Luna stay where they are.
 */
function antigravityPin(
	rung: TrackerModelRung,
	item: TrackerModelItem,
	{ type, ladder }: { type: TrackerTaskType; ladder: TrackerModelRung[] }
) {
	if (rung.cli === 'claude') return claudeOnAntigravity(rung, ladder);
	if (isAntigravityClaude(rung.model) || hasExplicitModel(item) || /terra|luna/i.test(rung.model))
		return undefined;
	return antigravityModel('opus', antigravityEffort(item, type), ladder);
}

/**
 * A pinned launch while the Antigravity rule is in force. When its Claude window is out, a pin
 * not named with --model takes Codex Sol medium; otherwise the pin keeps its own provider.
 */
export function antigravityPinnedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ allowanceOrder: order, kind }: { allowanceOrder?: TrackerAllowanceOrder; kind: TrackerTaskKind }
) {
	const type = trackerTaskType(item);
	if (!order || !item.model || type === 'computer-use' || exempt(item)) return undefined;
	const pin = parseTrackerModelSpec(item.model, ladder);
	const target = antigravityPin(pin, item, { type, ladder });
	if (!target) return undefined;
	if (!order.partner) return codexInstead(item, pin, { type, ladder, codex: order.codex, kind });
	return {
		rung: { ...target, pinned: true },
		kind,
		reason: `named ${item.model}; runs on the Antigravity Claude allowance`
	};
}

function codexInstead(
	item: TrackerModelItem,
	pin: TrackerModelRung,
	{
		type,
		ladder,
		codex,
		kind
	}: {
		type: TrackerTaskType;
		ladder: TrackerModelRung[];
		codex: boolean;
		kind: TrackerTaskKind;
	}
) {
	if (hasExplicitModel(item) || !codex || deployWork(item, type)) return undefined;
	const rung = pin.cli === 'codex' ? pin : parseUnpinned('sol:medium', ladder);
	return {
		rung: { ...rung, pinned: true },
		kind,
		reason: `named ${item.model}; Antigravity Claude is out, so Codex`
	};
}
