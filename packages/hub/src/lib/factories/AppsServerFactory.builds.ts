import {
	appsServerFail,
	authorizeScopedProject,
	normAppsEnv,
	safeAppsAddress
} from './AppsServerFactory';
import type {
	AppsApprovalRecord,
	AppsBuildOpenIntent,
	AppsBuildOpenIntentInput,
	AppsBuildSource,
	AppsBuildsList,
	AppsBuildSummary,
	AppsProjectRecord,
	AppsServerResult
} from './AppsServerFactory.types';

const VERSION_RE = /^v?\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.-]+)?$/;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function hashKey(value: string): string {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) hash = (((hash << 5) + hash) ^ value.charCodeAt(i)) >>> 0;
	return hash.toString(36);
}

function buildTimeMs(raw: string): number {
	const ms = Date.parse(raw);
	return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

const compareBuildsNewestFirst = (left: AppsBuildSource, right: AppsBuildSource): number =>
	buildTimeMs(right.builtAt) - buildTimeMs(left.builtAt) ||
	right.version.localeCompare(left.version, undefined, { numeric: true });

function envAddressForVersion(project: AppsProjectRecord, version: string): string | null {
	const isReady = (e: AppsProjectRecord['environments'][number]) =>
		Number(e.live !== false && e.health !== 'not-live' && e.asleep !== true);
	const ranked = project.environments
		.filter((entry) => entry.version.trim() === version)
		.sort((a, b) => isReady(b) - isReady(a));
	for (const entry of ranked) {
		const safe = safeAppsAddress(entry.address, project.allowedHosts);
		if (safe) return safe;
	}
	return null;
}

const matchingEnvironments = (project: AppsProjectRecord, version: string): string[] =>
	[
		...new Set(
			project.environments
				.filter((e) => e.version.trim() === version)
				.map((e) => normAppsEnv(e.environment))
		)
	].sort();

function findNearestOpenable(items: readonly AppsBuildSummary[], index: number): string | null {
	let bestIndex = -1;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let i = 0; i < items.length; i++) {
		const distance = Math.abs(i - index);
		if (items[i].openable && distance < bestDistance) {
			bestDistance = distance;
			bestIndex = i;
		}
	}
	return bestIndex >= 0 ? items[bestIndex].version : null;
}

function projectSingleBuild(project: AppsProjectRecord, raw: AppsBuildSource): AppsBuildSummary {
	const version = raw.version.trim();
	const address =
		raw.address !== undefined
			? safeAppsAddress(raw.address ?? '', project.allowedHosts)
			: envAddressForVersion(project, version);
	const openable = raw.openable !== false && address !== null;
	const fallbackReason =
		raw.openable === false
			? 'This build can no longer be opened.'
			: 'This build has no safe HTTPS address to open.';
	return {
		version,
		commit: raw.commit.trim(),
		builtAt: raw.builtAt.trim(),
		note: raw.note.trim(),
		address,
		openable,
		unavailableReason: openable ? null : raw.unavailableReason?.trim() || fallbackReason,
		nearestOpenableVersion: null,
		environments: matchingEnvironments(project, version)
	};
}

/** Projects owner-scoped published builds newest-first with safe openability and fallback. */
export function listProjectBuilds(
	project: AppsProjectRecord | null | undefined,
	actorId: string | null | undefined
): AppsServerResult<AppsBuildsList> {
	const auth = authorizeScopedProject(project, actorId);
	if (!auth.ok) return auth;
	const sorted = [...(auth.data.builds ?? [])].sort(compareBuildsNewestFirst);
	const initial = sorted.map((entry) => projectSingleBuild(auth.data, entry));
	const builds = initial.map((entry, index) =>
		entry.openable
			? entry
			: { ...entry, nearestOpenableVersion: findNearestOpenable(initial, index) }
	);
	return { ok: true, data: { projectId: auth.data.id, revision: auth.data.revision, builds } };
}

/** Computes the deterministic idempotency key for a build-open intent request. */
export function deriveBuildOpenIdempotencyKey(
	input: Pick<
		AppsBuildOpenIntentInput,
		'project' | 'version' | 'expectedRevision' | 'idempotencyKey'
	>
): string {
	const supplied = input.idempotencyKey?.trim();
	if (supplied && KEY_RE.test(supplied)) return supplied;
	const parts = [
		input.project?.id ?? 'x',
		'build-open',
		input.version.trim(),
		input.expectedRevision.trim()
	];
	return `apps-build-${hashKey(parts.join('|'))}`;
}

const buildApprovalValid = (a: AppsApprovalRecord | null | undefined, version: string) => {
	const env = a ? normAppsEnv(a.environment) : '';
	return Boolean(
		a?.approved &&
		a.approvedBy.trim() &&
		(env === 'build' || env === 'builds') &&
		a.version.trim() === version
	);
};

const buildIntentMatches = (
	prior: AppsBuildOpenIntent,
	projectId: string,
	input: AppsBuildOpenIntentInput
) =>
	prior.projectId === projectId &&
	prior.version === input.version.trim() &&
	prior.expectedRevision === input.expectedRevision.trim();

function buildFreshOpenIntent(
	project: AppsProjectRecord,
	target: AppsBuildSummary,
	input: AppsBuildOpenIntentInput,
	key: string
): AppsServerResult<AppsBuildOpenIntent> {
	const expectedRevision = input.expectedRevision.trim();
	if (expectedRevision !== project.revision) {
		return appsServerFail('REVISION_CONFLICT', 'Expected revision does not match current release.');
	}
	if (project.shownInHub === false) {
		return appsServerFail('APP_NOT_SHOWN_IN_HUB', 'App may not be shown inside the Hub.');
	}
	if (!target.openable || !target.address) {
		return {
			ok: false,
			code: 'BUILD_UNAVAILABLE',
			message: target.unavailableReason ?? 'This build can no longer be opened.',
			nearestOpenableVersion: target.nearestOpenableVersion
		};
	}
	const approvedBy = buildApprovalValid(input.approval, target.version)
		? input.approval!.approvedBy.trim()
		: null;
	const endpoint = `/api/projects/${encodeURIComponent(project.id)}/apps/builds/${encodeURIComponent(target.version)}/open`;
	return {
		ok: true,
		data: {
			action: 'open',
			method: 'POST',
			endpoint,
			projectId: project.id,
			version: target.version,
			commit: target.commit,
			address: target.address,
			expectedRevision,
			currentRevision: project.revision,
			idempotencyKey: key,
			approvedBy,
			replayed: false,
			typedIntentOnly: true,
			liveCall: false,
			executedProductionAction: false
		}
	};
}

/** Prepares a typed open intent for an authorized, published, openable build with no live IO. */
export function prepareBuildOpenIntent(
	input: AppsBuildOpenIntentInput
): AppsServerResult<AppsBuildOpenIntent> {
	const auth = authorizeScopedProject(input.project, input.actorId);
	if (!auth.ok) return auth;
	const version = input.version.trim();
	if (!VERSION_RE.test(version)) {
		return appsServerFail('BUILD_NOT_FOUND', 'Build version is invalid.');
	}
	const listed = listProjectBuilds(auth.data, input.actorId);
	if (!listed.ok) return listed;
	const target = listed.data.builds.find((entry) => entry.version === version);
	if (!target) return appsServerFail('BUILD_NOT_FOUND', 'Build not found.');
	const key = deriveBuildOpenIdempotencyKey({ ...input, version });
	const prior = input.existingIntents?.[key];
	if (prior) {
		return buildIntentMatches(prior, auth.data.id, input)
			? { ok: true, data: { ...prior, replayed: true } }
			: appsServerFail('REVISION_CONFLICT', 'Idempotency key was reused with different inputs.');
	}
	return buildFreshOpenIntent(auth.data, target, input, key);
}
