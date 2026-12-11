// @harness-uid u_gs5pnxnxt4
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	TrackerModelIncident,
	TrackerModelIncidentSkipOptions,
	TrackerModelIncidentSkipResult
} from './trackerModelIncident.types';

function sameIncidentModel(
	rung: { model: string; id?: string },
	incident: TrackerModelIncident
): boolean {
	const model = rung.model.toLowerCase();
	if (incident.model) return model === incident.model.toLowerCase();
	return Boolean(incident.rung && rung.id?.toLowerCase() === incident.rung.toLowerCase());
}

const effortOrder = ['low', 'medium', 'high', 'xhigh', 'max'];

function effortRank(effort: string | null | undefined): number {
	const index = effortOrder.indexOf((effort ?? '').toLowerCase());
	return index < 0 ? effortOrder.length : index;
}

/** True when a candidate rung is at or below the model+effort of a recorded quality incident. */
export function matchesModelIncident(
	rung: { model: string; effort?: string | null; id?: string },
	incident: TrackerModelIncident
): boolean {
	if (!sameIncidentModel(rung, incident)) return false;
	if (!incident.effort) return true;
	return effortRank(rung.effort) <= effortRank(incident.effort);
}

/** First recorded quality incident blocking this rung for the given task kind, if any. */
export function trackerModelIncident(
	rung: { model: string; effort?: string | null; id?: string },
	kind: string,
	incidents?: readonly TrackerModelIncident[]
): TrackerModelIncident | undefined {
	if (!incidents?.length) return undefined;
	const targetKind = kind.toLowerCase();
	return incidents.find(
		(incident) => incident.kind.toLowerCase() === targetKind && matchesModelIncident(rung, incident)
	);
}

export const matchingQualityIncident = trackerModelIncident;

/**
 * Advance past any model+effort with a recorded quality incident for this task kind.
 * Escalates to the next eligible step in `steps`, then `fallbackSteps`, or throws if exhausted.
 */
export function skipQualityIncidents(
	steps: readonly TrackerModelRung[],
	startIndex: number,
	options: TrackerModelIncidentSkipOptions
): TrackerModelIncidentSkipResult {
	const { kind, incidents, fallbackSteps = [] } = options;
	const clamped = Math.max(0, Math.min(startIndex, steps.length - 1));
	const kindIncidents = (incidents ?? []).filter(
		(incident) => incident.kind.toLowerCase() === kind.toLowerCase()
	);
	if (!kindIncidents.length) return { rung: steps[clamped], skipped: [], why: null };
	const skipped: TrackerModelRung[] = [];
	const candidates = [...steps.slice(clamped), ...fallbackSteps];
	for (const candidate of candidates) {
		if (!kindIncidents.some((incident) => matchesModelIncident(candidate, incident))) {
			return { rung: candidate, skipped, why: formatIncidentSkipReason(skipped, kind) };
		}
		skipped.push(candidate);
	}
	throw new RangeError(
		`all eligible models for ${kind} have recorded quality incidents; pin a model to override`
	);
}

function formatIncidentSkipReason(
	skipped: readonly TrackerModelRung[],
	kind: string
): string | null {
	if (!skipped.length) return null;
	const names = [
		...new Set(skipped.map((step) => (step.effort ? `${step.id}:${step.effort}` : step.id)))
	];
	return `skipped ${names.join(', ')} after quality incident on ${kind}`;
}

/** Higher rungs on the ladder than the last step in `steps`, filtered by provider constraints. */
export function incidentFallbackSteps(
	ladder: readonly TrackerModelRung[],
	steps: readonly TrackerModelRung[],
	claudeOnly: boolean
): TrackerModelRung[] {
	const lastId = steps.at(-1)?.id;
	const lastIndex = lastId ? ladder.findIndex(({ id }) => id === lastId) : -1;
	if (lastIndex < 0) return [];
	return ladder.slice(lastIndex + 1).filter(({ cli }) => !claudeOnly || cli === 'claude');
}

/** Skip quality incidents from a chosen rung or index along a route. */
export function guardRouteRung(
	steps: readonly TrackerModelRung[],
	startOrRung: number | TrackerModelRung,
	options: TrackerModelIncidentSkipOptions
): TrackerModelIncidentSkipResult {
	if (typeof startOrRung === 'number') return skipQualityIncidents(steps, startOrRung, options);
	const index = steps.findIndex(
		(step) => step.model === startOrRung.model && step.effort === startOrRung.effort
	);
	return index >= 0
		? skipQualityIncidents(steps, index, options)
		: skipQualityIncidents([startOrRung, ...steps], 0, options);
}

/** Build incident-skip options for a route from the ladder and active selection context. */
export function routeIncidentOptions(
	ladder: readonly TrackerModelRung[],
	steps: readonly TrackerModelRung[],
	{ kind, claude }: { kind: string; claude: boolean },
	incidents?: readonly TrackerModelIncident[]
): TrackerModelIncidentSkipOptions {
	return { kind, incidents, fallbackSteps: incidentFallbackSteps(ladder, steps, claude) };
}
