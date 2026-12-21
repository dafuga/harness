import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
import type {
	HarnessRevision,
	HarnessMeasurement
} from '$reports/models/explorer-ui/Harness.types';
import { hubEvidenceScope } from '../../routes/api/[...path]/hub-projection-service/hub-evidence-service/hubEvidenceScope';
import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import { hubHttp } from '../../utils/networking-security/hub-http/hubHttp';
import type { hubQuery } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hostedCapabilities } from '../../../../desktop/src/utils/hostedCapabilities';
import { executable } from './ProjectsServerFactory';
export { readPartHistory } from '../explorer/readPartHistory';
export { readCommitDetail } from '../explorer/readPartCommit';
export { readBuiltStatus } from '../explorer/readPartBuilt';

export async function readParts(
	c: Context,
	operation: string,
	parseQuery: typeof hubQuery
): Promise<Response> {
	const { actor, projection, projectId, request } = c;
	if (request.method !== 'GET') return hubHttp({ error: 'method-denied' }, 405);
	const params = new URL(request.url).searchParams;
	for (const key of ['commit', 'branch', 'entityId', 'path', 'version', 'sha256', 'page']) {
		if (params.getAll(key).length > 1) return hubFail('invalid-input');
	}
	if (operation === 'registry') {
		const commit = params.get('commit');
		if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
		return hubHttp(await projection.registry(actor, projectId, commit));
	}
	if (operation === 'snapshot') return readSnapshot(c, params);
	return readEntity(c, operation, parseQuery);
}
async function readSnapshot(c: Context, params: URLSearchParams) {
	const { actor, api, projection, projectId } = c;
	const commit = params.get('commit');
	if (commit !== null && !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
	const snapshot = await projection.snapshot(actor, projectId, {
		branch: params.get('branch'),
		commit
	});
	if (commit !== null && snapshot.revision.commit !== commit) return hubFail('revision-mismatch');
	const timings = await pageTimings(c, snapshot);
	const project = await api.getProject(actor, projectId),
		agents = await executable(c, project);
	if (timings && JSON.stringify(project.sourceRepository) !== timings.repository)
		return hubFail('forbidden');
	const entities = snapshot.entities.map((row) => {
		if (row.category !== 'pages') return row;
		const web = row.planned ? undefined : timings?.seconds.get(row.id);
		return { ...row, pageSpeed: web === undefined ? null : { loadSeconds: { Web: web } } };
	});
	return hubHttp({
		...snapshot,
		entities,
		writable: agents && !commit && snapshot.revision.atTip,
		capabilities: hostedCapabilities({ ...project, executionAvailable: agents }, projectId)
	});
}

function parseHistoryPage(raw: string | null): number {
	if (raw === null) return 1;
	if (!/^[1-9]\d*$/.test(raw)) return hubFail('invalid-input');
	const page = Number(raw);
	return Number.isSafeInteger(page) ? page : hubFail('invalid-input');
}

async function readEntity(
	c: Context,
	operation: string,
	parseQuery: typeof hubQuery
): Promise<Response> {
	if (!['entity', 'history', 'source', 'messages', 'threads', 'image'].includes(operation))
		return hubHttp({ error: 'not-found' }, 404);
	const { actor, api, projection, projectId, request } = c,
		q = parseQuery(request);
	const reads = {
		history: () =>
			projection.history(actor, projectId, {
				...q,
				page: parseHistoryPage(new URL(request.url).searchParams.get('page'))
			}),
		entity: () => projection.entity(actor, projectId, q),
		source: () => projection.source(actor, projectId, q),
		messages: () => projection.messages(actor, projectId, q),
		threads: () => api.listThreads(actor, { projectId, entityId: q.entityId, commit: q.commit })
	};
	if (operation === 'image')
		return new Response(new Uint8Array(await projection.image(actor, projectId, q)), {
			headers: {
				'Content-Type': 'image/png',
				'Cache-Control': 'no-store',
				'X-Content-Type-Options': 'nosniff'
			}
		});
	const read = Object.hasOwn(reads, operation) ? reads[operation as keyof typeof reads] : null;
	return read ? hubHttp(await read()) : hubHttp({ error: 'not-found' }, 404);
}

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
async function pageTimings(c: Context, snapshot: ProjectSnapshot) {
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
		const { revisions } = await hubEvidenceScope(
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
