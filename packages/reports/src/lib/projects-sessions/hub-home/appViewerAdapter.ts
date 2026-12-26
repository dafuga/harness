import { restoredEnvironment } from '../../../../../hub/src/lib/factories/AppsFactory.last';
import { readAppViewer } from './appViewerRead';
import { z } from 'zod';
import {
	AppsFactoryError,
	projectAppsViewer
} from '../../../../../hub/src/lib/factories/AppsFactory';
import type { AppsViewerEnvironment } from '../../../../../hub/src/lib/factories/AppsFactory.types';
import { sanitizeAppUrl } from '../../../components/projects-sessions/hub-home/BrowserBar';
import type { AppEnvironmentItem } from '../../../components/projects-sessions/hub-home/BrowserBar.types';
import type {
	AppViewerLoadOptions,
	AppViewerLoadResult,
	AppsListPayload
} from './appViewerAdapter.types';

const HEALTH_SCHEMA = z.enum(['healthy', 'degraded', 'unhealthy', 'asleep', 'not-live', 'unknown']);

const ENV_SUMMARY_SCHEMA = z.object({
	order: z.number().int().nonnegative(),
	environment: z.string().trim().min(1),
	address: z.string().nullable(),
	version: z.string(),
	health: HEALTH_SCHEMA,
	live: z.boolean(),
	asleep: z.boolean(),
	secureBrowser: z.boolean()
});

const APPS_LIST_SCHEMA = z.object({
	projectId: z.string().trim().min(1),
	revision: z.string().trim().min(1),
	environmentsInOrder: z.array(ENV_SUMMARY_SCHEMA)
});

function fail(
	reason: Extract<AppViewerLoadResult, { ok: false }>['reason'],
	message: string,
	status?: number
): AppViewerLoadResult {
	return { ok: false, reason, message, ...(status === undefined ? {} : { status }) };
}

function normalizeHosts(hosts?: readonly string[]): readonly string[] | undefined {
	if (hosts === undefined) return undefined;
	return hosts.map((entry) => entry.trim().toLowerCase()).filter(Boolean);
}

function toEnvironmentItem(
	env: AppsViewerEnvironment,
	allowedHosts?: readonly string[]
): AppEnvironmentItem {
	const check = sanitizeAppUrl(env.address, allowedHosts);
	return {
		id: env.id,
		name: env.name,
		version: env.version,
		revision: env.revision,
		address: check.ok ? check.href : null,
		health: env.health,
		state: env.state,
		canBeOpened: env.canBeOpened,
		allowedHosts
	};
}

function hasEmptyAllowlistConflict(
	payload: AppsListPayload,
	trustedHosts?: readonly string[]
): boolean {
	return (
		trustedHosts !== undefined &&
		trustedHosts.length === 0 &&
		payload.environmentsInOrder.some((entry) => Boolean(entry.address))
	);
}

function statusFailure(status: number): AppViewerLoadResult {
	if (status === 404) {
		return fail('not-found', 'App environments not found for this project.', 404);
	}
	if (status === 401 || status === 403) {
		return fail('unauthorized', 'You do not have access to this app.', status);
	}
	return fail('unavailable', 'App environments are currently unavailable.', status);
}

function runAppsProjection(
	payload: AppsListPayload,
	options: AppViewerLoadOptions,
	trustedHosts?: readonly string[]
): AppViewerLoadResult {
	const projectId = options.projectId.trim();
	const projectName = options.projectName?.trim() || projectId;
	const chosen =
		options.preferredEnvironment?.trim() ||
		restoredEnvironment(
			options.lastUsedStore,
			projectId,
			payload.revision,
			payload.environmentsInOrder
		) ||
		payload.environmentsInOrder[0].environment;
	try {
		const projection = projectAppsViewer({
			project: {
				id: projectId,
				name: projectName,
				authorized: true,
				shownInHub: options.shownInHub,
				allowedHosts: trustedHosts
			},
			environments: payload.environmentsInOrder.map((entry) => ({
				id: entry.environment,
				version: entry.version,
				revision: payload.revision,
				address: entry.address,
				health: entry.health,
				live: entry.live,
				asleep: entry.asleep,
				secureBrowser: entry.secureBrowser
			})),
			chosenEnvironment: chosen
		});
		return {
			ok: true,
			projectId,
			projectName,
			revision: payload.revision,
			environments: projection.environmentList.map((env) => toEnvironmentItem(env, trustedHosts)),
			selectedEnvironmentId: projection.chosenEnvironment.id,
			openInSecureBrowser: projection.openInSecureBrowser,
			projection
		};
	} catch (error) {
		if (error instanceof AppsFactoryError && error.code === 'UNAUTHORIZED_ACCESS') {
			return fail('host-blocked', error.message);
		}
		return fail('unavailable', 'Chosen environment could not be prepared.');
	}
}

function projectFromPayload(
	payload: AppsListPayload,
	options: AppViewerLoadOptions,
	trustedHosts?: readonly string[]
): AppViewerLoadResult {
	const projectId = options.projectId.trim();
	const projectName = options.projectName?.trim() || projectId;
	if (payload.projectId !== projectId) {
		return fail('invalid-response', 'Environment response did not match the selected project.');
	}
	if (payload.environmentsInOrder.length === 0) {
		return {
			ok: true,
			projectId,
			projectName,
			revision: payload.revision,
			environments: [],
			selectedEnvironmentId: null,
			openInSecureBrowser: options.shownInHub === false,
			projection: null
		};
	}
	if (hasEmptyAllowlistConflict(payload, trustedHosts)) {
		return fail('host-blocked', 'No trusted hosts are configured for this project.');
	}
	return runAppsProjection(payload, options, trustedHosts);
}

/** Reads project environments from the Hub Apps route and projects them through AppsFactory. */
export async function readProjectApps(options: AppViewerLoadOptions): Promise<AppViewerLoadResult> {
	const projectId = options.projectId.trim();
	if (!projectId) return fail('missing-project', 'No project selected.');
	const trustedHosts = normalizeHosts(options.allowedHosts);
	const url = `/api/projects/${encodeURIComponent(projectId)}/apps`;
	try {
		const reply = await readAppViewer(url, options.fetcher);
		if (!reply) return fail('unavailable', 'App environments are currently unavailable.');
		if (!reply.ok) return statusFailure(reply.status);
		const parsed = APPS_LIST_SCHEMA.safeParse(reply.data);
		if (!parsed.success) return fail('invalid-response', 'Environment response was invalid.');
		return projectFromPayload(parsed.data, options, trustedHosts);
	} catch {
		return fail('invalid-response', 'Environment response could not be read.');
	}
}

export {
	appCommentVersionId,
	readProjectAppComments,
	submitProjectAppComment
} from './appViewerComments';
