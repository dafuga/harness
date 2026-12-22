import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
import type {
	HarnessRevision,
	HarnessMeasurement
} from '$reports/models/explorer-ui/Harness.types';
import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';

function evidencePin(c: Context, snapshot: ProjectSnapshot) {
	const pin = snapshot.cache?.identity;
	if (!pin?.notesRevision || !pin.evidenceRevision) return;
	if (
		snapshot.project.id !== c.projectId ||
		pin.projectId !== c.projectId ||
		pin.principalId !== c.actor.id ||
		pin.sourceCommit !== snapshot.revision.commit
	)
		return;
	return { ...pin, notesRevision: pin.notesRevision };
}

// Resolve one pinned evidence history for the entire catalog, never one per page.
export async function pageTimings(c: Context, snapshot: ProjectSnapshot) {
	const { actor, projectId, projection } = c;
	const pin = evidencePin(c, snapshot);
	if (!pin) return;
	const page = snapshot.entities.find((row) => row.category === 'pages' && !row.planned);
	if (!page) return;
	const { branch, commit, tip } = snapshot.revision;
	try {
		const base = await projection.load(actor, projectId, commit);
		const keys = ['repositoryId', 'sourceTree', 'notesRevision', 'evidenceRevision'] as const;
		if (keys.some((key) => base.identity[key] !== pin[key])) return;
		// Most commits have no check. Avoid opening the complete evidence history for those.
		const notes = await base.source.tree(base.repository, pin.notesRevision);
		if (!notes.some((entry) => entry.path.replaceAll('/', '') === commit)) return;
		const { revisions } = await projection.evidenceScope(
			base,
			{
				projectId,
				branch,
				commit,
				entityId: page.id,
				mode: commit === tip ? 'current' : 'commit'
			},
			tip
		);
		return { repository: JSON.stringify(base.repository), seconds: webSeconds(revisions.head) };
	} catch {
		// An unreadable optional check must not hide the catalog. Membership is rechecked above.
		return;
	}
}

function passedChecks(head: HarnessRevision) {
	const observations = head.records
		.filter((r) => r.valid && r.status === 'passed' && r.source.commit === head.commit)
		.map((r) => ({ finishedAt: r.finishedAt, measurements: r.measurements }));
	for (const { green, units, gap } of head.regressions ?? []) {
		if (gap || green?.status !== 'passed' || green.commit !== head.commit) continue;
		observations.push({
			finishedAt: green.finishedAt,
			measurements: (green.measurements ?? []).filter((m) => units.includes(m.unit))
		});
	}
	return observations.sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
}

function measuredSeconds(m: HarnessMeasurement) {
	// Preview and fixture documents also publish browser-navigation-ms.
	if (!m.method?.startsWith('Whole route Chromium NavigationTiming')) return;
	if (m.value === null || !Number.isFinite(m.value) || m.value <= 0) return;
	return m.value / 1000;
}

function webNavigation(m: HarnessMeasurement, commit: string) {
	return (
		m.metric === 'browser-navigation-ms' &&
		m.target === 'http' &&
		m.unitOfMeasure === 'ms' &&
		m.testedRevision === commit &&
		m.profile &&
		m.workload &&
		!m.callable &&
		!m.partial &&
		!m.unavailable
	);
}

// PageSpeed has one Web slot. Keep the slowest observed load from the latest matching check.
function webSeconds(head: HarnessRevision) {
	const seconds = new Map<string, number>();
	for (const run of passedChecks(head)) {
		const times = new Map<string, number>();
		for (const m of run.measurements) {
			if (!webNavigation(m, head.commit) || seconds.has(m.unit)) continue;
			const value = measuredSeconds(m);
			if (value !== undefined) times.set(m.unit, Math.max(times.get(m.unit) ?? 0, value));
		}
		for (const [unit, time] of times) seconds.set(unit, time);
	}
	return seconds;
}
