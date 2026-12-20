import type {
	AppsAddressVersionHealth,
	AppsEnvironmentCheckReport,
	AppsHealthCheckInput,
	AppsProjectRecord,
	AppsReleaseOutcome,
	AppsServerErrorCode,
	AppsServerResult
} from './AppsServerFactory.types';

const ALIASES: Record<string, string> = {
	dev: 'development',
	stage: 'staging',
	qa: 'staging',
	test: 'staging',
	prod: 'production',
	live: 'production'
};
const ORDER: Record<string, number> = {
	development: 0,
	preview: 1,
	staging: 2,
	production: 3
};

export const appsServerFail = <T>(
	code: AppsServerErrorCode,
	message: string,
	outcome?: AppsReleaseOutcome
): AppsServerResult<T> =>
	outcome ? { ok: false, code, message, outcome } : { ok: false, code, message };

export const normAppsEnv = (raw: string): string => {
	const slug = raw
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return ALIASES[slug] ?? slug;
};

/** Validates that an address uses HTTPS without credentials and matches allowedHosts when set. */
export function safeAppsAddress(raw: string, allowedHosts?: readonly string[]): string | null {
	try {
		const url = new URL(raw.trim());
		if (url.protocol !== 'https:' || url.username || url.password) return null;
		const host = url.hostname.toLowerCase();
		if (allowedHosts?.length && !allowedHosts.some((h) => h.trim().toLowerCase() === host)) {
			return null;
		}
		return url.toString().replace(/\/$/, '');
	} catch {
		return null;
	}
}

function compareEnvNames(leftRaw: string, rightRaw: string): number {
	const left = normAppsEnv(leftRaw);
	const right = normAppsEnv(rightRaw);
	return (ORDER[left] ?? 4) - (ORDER[right] ?? 4) || left.localeCompare(right);
}

/** Verifies membership for the scoped project; non-members always see PROJECT_NOT_FOUND. */
export function authorizeScopedProject(
	project: AppsProjectRecord | null | undefined,
	actorId: string | null | undefined
): AppsServerResult<AppsProjectRecord> {
	const actor = actorId?.trim();
	const member = Boolean(
		project?.id.trim() && actor && (project.ownerId === actor || project.memberIds.includes(actor))
	);
	return member
		? { ok: true, data: project! }
		: appsServerFail('PROJECT_NOT_FOUND', 'Project not found.');
}

/** Orders environments and projects address, version and health for a scoped project. */
export function listProjectEnvironments(
	project: AppsProjectRecord | null | undefined,
	actorId: string | null | undefined
): AppsServerResult<AppsAddressVersionHealth> {
	const auth = authorizeScopedProject(project, actorId);
	if (!auth.ok) return auth;
	const environmentsInOrder = [...auth.data.environments]
		.sort((a, b) => compareEnvNames(a.environment, b.environment))
		.map((entry, order) => ({
			order,
			environment: normAppsEnv(entry.environment),
			address: safeAppsAddress(entry.address, auth.data.allowedHosts),
			version: entry.version.trim(),
			health: entry.health,
			live: entry.live ?? entry.health !== 'not-live',
			asleep: entry.asleep ?? entry.health === 'asleep',
			secureBrowser: entry.secureBrowser === true || auth.data.shownInHub === false
		}));
	const byEnvironment = Object.fromEntries(
		environmentsInOrder.map((entry) => [
			entry.environment,
			{ address: entry.address, version: entry.version, health: entry.health }
		])
	);
	return {
		ok: true,
		data: {
			projectId: auth.data.id,
			revision: auth.data.revision,
			environmentsInOrder,
			byEnvironment
		}
	};
}

/** Projects adapter-passed health check snapshots and flags conflicting duplicates. */
export function checkEachEnvironment(
	checks: readonly AppsHealthCheckInput[]
): AppsServerResult<AppsEnvironmentCheckReport> {
	const byEnvironment: Record<string, AppsHealthCheckInput & { healthy: boolean }> = {};
	for (const raw of checks) {
		const environment = normAppsEnv(raw.environment);
		const prev = byEnvironment[environment];
		if (prev && (prev.version !== raw.version || prev.health !== raw.health)) {
			return appsServerFail('REVISION_CONFLICT', `Conflicting health checks for ${environment}.`);
		}
		byEnvironment[environment] = { ...raw, environment, healthy: raw.health === 'healthy' };
	}
	const list = Object.values(byEnvironment).sort((a, b) =>
		compareEnvNames(a.environment, b.environment)
	);
	const healthyCount = list.filter((entry) => entry.healthy).length;
	const allHealthy = list.length > 0 && healthyCount === list.length;
	const hasUnhealthy = !list.length || list.some((entry) => entry.health === 'unhealthy');
	let status: AppsEnvironmentCheckReport['status'] = 'degraded';
	if (allHealthy) status = 'healthy';
	else if (hasUnhealthy) status = 'unhealthy';
	return {
		ok: true,
		data: {
			checks: list,
			byEnvironment,
			checkedCount: list.length,
			healthyCount,
			allHealthy,
			status
		}
	};
}

export {
	deriveBuildOpenIdempotencyKey,
	listProjectBuilds,
	prepareBuildOpenIntent
} from './AppsServerFactory.builds';

export {
	deriveReleaseIdempotencyKey,
	prepareReleaseIntent,
	recordReleaseOutcome
} from './AppsServerFactory.releases';

function validHubOrigin(origin: string | undefined, environment: string | undefined): URL | null {
	const trimmed = origin?.trim();
	const envOk = environment === 'production' || environment === 'staging';
	if (!envOk || !trimmed || !/^https:\/\/[^/?#@]+\/?$/.test(trimmed)) return null;
	return safeAppsAddress(trimmed) ? new URL(trimmed) : null;
}

function deployedBuild(revision: string) {
	const stamp = /^\d+\.\d+\.\d+-([0-9a-f]{40})\.(\d{13})$/.exec(revision);
	if (!stamp || revision.length > 64) return {};
	return {
		builds: [
			{
				version: revision,
				commit: stamp[1]!,
				builtAt: new Date(Number(stamp[2])).toISOString(),
				note: ''
			}
		]
	};
}

/** The host app is available at its configured origin even without a separate project publication. */
export function deployedHubProject(
	id: string,
	ownerId: string,
	config: { HARNESS_PUBLIC_ORIGIN?: string; HARNESS_ENVIRONMENT?: string },
	revision: string
): AppsProjectRecord | null {
	if (id !== 'harness' || !ownerId.trim() || !revision?.trim()) return null;
	const url = validHubOrigin(config.HARNESS_PUBLIC_ORIGIN, config.HARNESS_ENVIRONMENT);
	if (!url) return null;
	return {
		id,
		ownerId,
		name: 'Harness',
		memberIds: [],
		revision,
		allowedHosts: [url.hostname],
		...deployedBuild(revision),
		environments: [
			{
				environment: config.HARNESS_ENVIRONMENT!,
				address: url.origin,
				version: revision,
				health: 'unknown'
			}
		]
	};
}
