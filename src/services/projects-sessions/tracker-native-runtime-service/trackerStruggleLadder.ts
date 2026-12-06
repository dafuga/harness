// @harness-uid u_bl6xl2h4a3
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerLaunchRung } from '../../agents-providers/TrackerDispatcherService.types';
import { ladderFrom } from '../../../utils/agents-providers/parseTrackerModelSpec';
import { geminiStruggleNext } from '../../../utils/agents-providers/trackerEscalation';
import type { QuotaEscalationEvent } from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { RunStruggleSignal } from './trackerStruggleSignals';

export interface StruggleEscalationStep {
	rung: TrackerLaunchRung | null;
	needsDaniel: boolean;
	fromSpec: string;
	toSpec: string;
}

export function nextStruggleStep(run: TrackerListedRun): StruggleEscalationStep {
	const fromSpec = `${run.model}${run.effort ? `:${run.effort}` : ''}`;
	const ladder = ladderFrom();
	if (run.cli === 'gemini' || run.model.startsWith('gemini-')) {
		return finalizeStep(
			fromSpec,
			geminiStruggleNext({ model: run.model, effort: run.effort }, ladder)
		);
	}
	const idx = ladder.findIndex((r) => r.id === run.rung || r.model === run.model);
	const next = idx >= 0 ? ladder[idx + 1] : undefined;
	if (next) {
		const rung: TrackerLaunchRung = {
			id: next.id,
			cli: next.cli,
			model: next.model,
			effort: next.effort,
			pinned: false
		};
		return {
			rung,
			needsDaniel: false,
			fromSpec,
			toSpec: `${rung.model}:${rung.effort ?? 'medium'}`
		};
	}
	return finalizeStep(
		fromSpec,
		geminiStruggleNext({ model: undefined, effort: undefined }, ladder)
	);
}

function finalizeStep(
	fromSpec: string,
	picked: { rung: TrackerLaunchRung | null; needsDaniel: boolean }
): StruggleEscalationStep {
	const { rung } = picked;
	const hitsNeonHigh =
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
	if (step.needsDaniel) {
		return `stopped: auto-escalate run ${run.id} at ${step.fromSpec}; needs Daniel (${kind}: ${reason})`;
	}
	return `stopped: auto-escalate run ${run.id} from ${step.fromSpec} to ${step.toSpec} (${kind}: ${reason})`;
}

export function appendQuotaEscalation(
	store: TrackerPersistenceService,
	event: QuotaEscalationEvent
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
	store.writeMeta({
		[`tracker_struggle_escalation:${event.itemId}`]: JSON.stringify({
			at: event.at,
			runId: event.runId,
			signal: event.signal,
			reason: event.reason
		}),
		tracker_quota_escalations: JSON.stringify([...existing.slice(-99), event])
	});
}
