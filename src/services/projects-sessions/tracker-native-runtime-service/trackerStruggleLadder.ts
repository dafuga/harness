// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerLaunchRung } from '../../agents-providers/TrackerDispatcherService.types';
import { parseUnpinned } from '../../../utils/agents-providers/fixedTaskRoute';
import { ladderFrom } from '../../../utils/agents-providers/parseTrackerModelSpec';
import { geminiStruggleNext } from '../../../utils/agents-providers/trackerEscalation';
import type { QuotaEscalationEvent } from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { parseJsonTime, parsedNotes } from './trackerStrugglePredicates';
import type { RunStruggleSignal } from './trackerStruggleSignals';

const hardestTagPattern = /\b(?:tier|difficulty|routing)\s*[:=]\s*hardest\b|\[hardest\]/i;
const sameModelCheckRetryPattern = /fix your own lint\/type\/test failures/i;

export function hasPriorSameModelCheckRetry(
	store: TrackerPersistenceService,
	item: TrackerItem
): boolean {
	if (parseJsonTime(store.getMeta(`tracker_struggle_check_retry:${item.id}`)) > 0) return true;
	return parsedNotes(item).some((n) => sameModelCheckRetryPattern.test(n.text));
}

export interface StruggleEscalationStep {
	rung: TrackerLaunchRung | null;
	needsDaniel: boolean;
	sameModelRetry?: boolean;
	fromSpec: string;
	toSpec: string;
}

export function isHardestItem(item: TrackerItem): boolean {
	const tagged = item as TrackerItem & { tier?: string | null; task_difficulty?: string | null };
	if (
		tagged.tier?.toLowerCase() === 'hardest' ||
		tagged.task_difficulty?.toLowerCase() === 'hardest'
	) {
		return true;
	}
	const fields = [item.title, item.next_step, item.notes, ...parsedNotes(item).map((n) => n.text)];
	return fields.some((value) => Boolean(value && hardestTagPattern.test(value)));
}

function sameModelStep(
	fromSpec: string,
	ladder: ReturnType<typeof ladderFrom>
): StruggleEscalationStep {
	const same = parseUnpinned(fromSpec, ladder);
	const rung: TrackerLaunchRung = {
		id: same.id,
		cli: same.cli,
		model: same.model,
		effort: same.effort,
		pinned: false
	};
	return {
		rung,
		needsDaniel: false,
		sameModelRetry: true,
		fromSpec,
		toSpec: `${rung.model}:${rung.effort ?? 'medium'}`
	};
}

function nonGeminiNextStep(
	run: TrackerListedRun,
	fromSpec: string,
	ladder: ReturnType<typeof ladderFrom>,
	hardest: boolean
): StruggleEscalationStep {
	const idx = ladder.findIndex((r) => r.id === run.rung || r.model === run.model);
	const next = idx >= 0 ? ladder[idx + 1] : undefined;
	if (!next) {
		return finalizeStep(
			fromSpec,
			geminiStruggleNext({ model: undefined, effort: undefined }, ladder, { hardest }),
			hardest
		);
	}
	const rung: TrackerLaunchRung = {
		id: next.id,
		cli: next.cli,
		model: next.model,
		effort: next.effort,
		pinned: false
	};
	return { rung, needsDaniel: false, fromSpec, toSpec: `${rung.model}:${rung.effort ?? 'medium'}` };
}

export function nextStruggleStep(
	run: TrackerListedRun,
	options?: { item?: TrackerItem; sameModelRetry?: boolean }
): StruggleEscalationStep {
	const fromSpec = `${run.model}${run.effort ? `:${run.effort}` : ''}`;
	const ladder = ladderFrom();
	if (options?.sameModelRetry) return sameModelStep(fromSpec, ladder);
	const hardest = options?.item ? isHardestItem(options.item) : false;
	if (run.cli === 'gemini' || run.model.startsWith('gemini-')) {
		return finalizeStep(
			fromSpec,
			geminiStruggleNext({ model: run.model, effort: run.effort }, ladder, { hardest }),
			hardest
		);
	}
	return nonGeminiNextStep(run, fromSpec, ladder, hardest);
}

function finalizeStep(
	fromSpec: string,
	picked: { rung: TrackerLaunchRung | null; needsDaniel: boolean },
	hardest: boolean
): StruggleEscalationStep {
	const { rung } = picked;
	const hitsNeonHigh =
		!hardest &&
		rung?.model === 'gemini-4-neon' &&
		Boolean(rung.effort) &&
		rung.effort !== 'medium' &&
		rung.effort !== 'low';
	if (picked.needsDaniel || !rung || hitsNeonHigh) {
		return { rung: null, needsDaniel: true, fromSpec, toSpec: 'needs-daniel' };
	}
	return { rung, needsDaniel: false, fromSpec, toSpec: `${rung.model}:${rung.effort ?? 'medium'}` };
}

export function formatStruggleHandoffNote(
	entry: RunStruggleSignal,
	step: StruggleEscalationStep
): string {
	const { run, kind, reason } = entry;
	if (step.sameModelRetry) {
		return `stopped: auto-retry run ${run.id} on ${step.fromSpec} (${kind}: ${reason}). Next run: fix your own lint/type/test failures.`;
	}
	if (step.needsDaniel) {
		return `stopped: auto-escalate run ${run.id} at ${step.fromSpec}; needs Daniel (${kind}: ${reason})`;
	}
	return `stopped: auto-escalate run ${run.id} from ${step.fromSpec} to ${step.toSpec} (${kind}: ${reason})`;
}

export function appendQuotaEscalation(
	store: TrackerPersistenceService,
	event: QuotaEscalationEvent,
	options?: { sameModelRetry?: boolean }
): void {
	const raw = store.getMeta('tracker_quota_escalations');
	let existing: QuotaEscalationEvent[] = [];
	if (raw) {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) existing = parsed as QuotaEscalationEvent[];
		} catch {
			existing = [];
		}
	}
	const metaKey = options?.sameModelRetry
		? `tracker_struggle_check_retry:${event.itemId}`
		: `tracker_struggle_escalation:${event.itemId}`;
	store.writeMeta({
		[metaKey]: JSON.stringify({
			at: event.at,
			runId: event.runId,
			signal: event.signal,
			reason: event.reason
		}),
		tracker_quota_escalations: JSON.stringify([...existing.slice(-99), event])
	});
}
