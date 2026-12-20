import { normAppsEnv as normEnv } from './AppsServerFactory';
import type {
	AppsFactoryErrorCode,
	AppsLastUsedStore,
	AppsLastUsedUpdateInput,
	AppsLastUsedUpdateResult,
	AppsViewerEnvironment,
	AppsViewerEnvironmentInput,
	AppsViewerInput,
	AppsViewerProjection,
	AppsViewerProject,
	AppsViewerState
} from './AppsFactory.types';

/** Typed contract error thrown by strict AppsFactory projections. */
export class AppsFactoryError extends Error {
	readonly code: AppsFactoryErrorCode;
	constructor(code: AppsFactoryErrorCode, message: string) {
		super(message);
		this.name = 'AppsFactoryError';
		this.code = code;
	}
}

const ENV_ORDER: Record<string, number> = { development: 0, preview: 1, staging: 2, production: 3 };
const OPENABILITY = {
	asleep: 'asleep',
	'not-live': 'not-live',
	ready: 'yes',
	'secure-browser': 'yes'
} as const;
const RECOVERY = {
	asleep: 'offer-start',
	'secure-browser': 'open-secure-browser',
	'not-live': 'unavailable',
	ready: 'none'
} as const;
const revText = (value: string | number) => String(value).trim();

function hostAllowed(hostname: string, allowedHosts?: readonly string[]): boolean {
	const ok = !allowedHosts?.length;
	const target = hostname.trim().toLowerCase();
	if (ok) return true;
	return allowedHosts.some((h) => {
		try {
			const r = h.trim().toLowerCase();
			return Boolean(r) && (r.includes('://') ? new URL(r).hostname : r.split('/')[0]) === target;
		} catch {
			return false;
		}
	});
}

const safeAddr = (raw: string | null | undefined, allowed?: readonly string[]) => {
	try {
		const u = new URL(raw?.trim() ?? '');
		const ok =
			u.protocol === 'https:' && !u.username && !u.password && hostAllowed(u.hostname, allowed);
		return ok ? u.toString().replace(/\/$/, '') : null;
	} catch {
		return null;
	}
};

function resolveState(
	env: AppsViewerEnvironmentInput,
	project: AppsViewerProject
): AppsViewerState {
	if (env.asleep === true || env.health === 'asleep') return 'asleep';
	if (env.live === false || env.health === 'not-live') return 'not-live';
	const secure = project.shownInHub === false || project.secureBrowser === true;
	return secure || env.secureBrowser === true ? 'secure-browser' : 'ready';
}

function projectEnv(
	entry: AppsViewerEnvironmentInput,
	project: AppsViewerProject,
	selectedId: string
): AppsViewerEnvironment {
	const id = normEnv(entry.id);
	const state = resolveState(entry, project);
	return {
		id,
		name: entry.name?.trim() || id,
		version: entry.version.trim(),
		revision: revText(entry.revision),
		address: safeAddr(entry.address, project.allowedHosts),
		health: entry.health ?? (state === 'asleep' ? 'asleep' : 'unknown'),
		state,
		canBeOpened: OPENABILITY[state],
		selected: id === selectedId
	};
}

function assertEnvAccess(
	project: AppsViewerProject,
	chosenRaw: AppsViewerEnvironmentInput,
	chosenId: string
): string | null {
	const envAllowed =
		!project.allowedEnvironments?.length ||
		project.allowedEnvironments.map(normEnv).includes(chosenId);
	if (!envAllowed || chosenRaw.accessGranted === false) {
		throw new AppsFactoryError('UNAUTHORIZED_ACCESS', 'Environment access is not authorized.');
	}
	const address = chosenRaw.address ? safeAddr(chosenRaw.address, project.allowedHosts) : null;
	if (chosenRaw.address && !address) {
		throw new AppsFactoryError('UNAUTHORIZED_ACCESS', 'Environment host is not authorized.');
	}
	return address;
}

function authorizedChosen(input: AppsViewerInput): {
	project: AppsViewerProject;
	chosenRaw: AppsViewerEnvironmentInput;
	address: string | null;
} {
	const project = input.project;
	if (!project?.id.trim() || project.authorized !== true) {
		throw new AppsFactoryError('UNAUTHORIZED_ACCESS', 'Project access is not authorized.');
	}
	const chosenId = input.chosenEnvironment ? normEnv(input.chosenEnvironment) : '';
	const chosenRaw = chosenId
		? input.environments.find((e) => normEnv(e.id) === chosenId)
		: undefined;
	if (!chosenRaw) throw new AppsFactoryError('NOT_LIVE', 'Chosen environment is not live.');
	return { project, chosenRaw, address: assertEnvAccess(project, chosenRaw, chosenId) };
}

/** Pure typed projection of environments, version, openability and target address for the viewer. */
export function projectAppsViewer(input: AppsViewerInput): AppsViewerProjection {
	const { project, chosenRaw, address } = authorizedChosen(input);
	const chosenId = normEnv(chosenRaw.id);
	const environmentList = input.environments
		.map((entry) => projectEnv(entry, project, chosenId))
		.sort((a, b) => (ENV_ORDER[a.id] ?? 4) - (ENV_ORDER[b.id] ?? 4) || a.id.localeCompare(b.id));
	const chosen = environmentList.find((entry) => entry.id === chosenId)!;
	const expected = input.expectedRevision ?? project.expectedRevision;
	const conflict = expected !== undefined && revText(expected) !== chosen.revision;
	const canOpen = chosen.canBeOpened === 'yes';
	return {
		projectId: project.id.trim(),
		state: chosen.state,
		addressToShow: canOpen ? address : null,
		environmentList,
		chosenEnvironment: chosen,
		version: chosen.version,
		revision: chosen.revision,
		canBeOpened: chosen.canBeOpened,
		openInSecureBrowser: chosen.state === 'secure-browser',
		commentsPreserved: canOpen,
		recoveryAction: RECOVERY[chosen.state],
		lastUsedPreference: {
			projectId: project.id.trim(),
			environmentId: chosen.id,
			revision: chosen.revision,
			save: canOpen && !conflict,
			revisionConflict: conflict
		}
	};
}

/** Strict contract entrypoint that throws declared AppsFactory errors for non-embeddable targets. */
export function prepareViewerTarget(input: AppsViewerInput): AppsViewerProjection {
	const view = projectAppsViewer(input);
	const checks: ReadonlyArray<[boolean, AppsFactoryErrorCode, string]> = [
		[
			input.project?.shownInHub === false,
			'APP_NOT_SHOWN_IN_HUB',
			'App may not be shown inside the Hub.'
		],
		[view.state === 'asleep', 'ENVIRONMENT_ASLEEP', 'Chosen environment is asleep.'],
		[view.state === 'not-live', 'NOT_LIVE', 'Chosen environment is not live.'],
		[
			view.lastUsedPreference.revisionConflict,
			'REVISION_CONFLICT',
			'Environment revision has changed.'
		]
	];
	const failed = checks.find(([hit]) => hit);
	if (failed) throw new AppsFactoryError(failed[1], failed[2]);
	return view;
}

/** Pure revision-checked, idempotent update for the device's last-used environment. */
export function recordLastUsedEnvironment(
	store: AppsLastUsedStore,
	input: AppsLastUsedUpdateInput
): AppsLastUsedUpdateResult {
	if (!input.authorized || !input.projectId.trim()) {
		return { saved: false, replayed: false, errorCode: 'UNAUTHORIZED_ACCESS', store };
	}
	const projectId = input.projectId.trim();
	const environmentId = normEnv(input.environmentId);
	const current = revText(input.currentRevision);
	const existing = store[projectId];
	if (existing?.environmentId === environmentId && existing.revision === current) {
		return { saved: true, replayed: true, errorCode: null, store };
	}
	if (!environmentId || !current || revText(input.expectedRevision) !== current) {
		return { saved: false, replayed: false, errorCode: 'REVISION_CONFLICT', store };
	}
	return {
		saved: true,
		replayed: false,
		errorCode: null,
		store: { ...store, [projectId]: { environmentId, revision: current } }
	};
}
