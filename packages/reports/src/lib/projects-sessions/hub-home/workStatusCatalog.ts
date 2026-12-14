import type {
	StatusPillModel,
	StatusPillTone,
	WorkStatusEntry,
	WorkStatusId
} from './workStatusCatalog.types';

/**
 * The ONE shared status -> colour + word catalog for tasks and runs across
 * Tasks board, Scheduled, Home, and project pages. Every colour token comes
 * exclusively from appStyleTokensConfig.roles.Colors and every tone matches StatusPill.
 */
export const WORK_STATUS_CATALOG: Readonly<Record<WorkStatusId, WorkStatusEntry>> = {
	blocked: {
		id: 'blocked',
		label: 'Blocked',
		tone: 'warning',
		color: '--hx-color-warning',
		soft: '--hx-color-warning-soft',
		line: '--hx-color-warning-line',
		ink: '--hx-color-warning-ink'
	},
	running: {
		id: 'running',
		label: 'Running',
		tone: 'info',
		color: '--hx-color-info',
		soft: '--hx-color-info-soft',
		line: '--hx-color-info-line',
		ink: '--hx-color-info'
	},
	queued: {
		id: 'queued',
		label: 'Queued',
		tone: 'info',
		color: '--hx-color-info',
		soft: '--hx-color-info-soft',
		line: '--hx-color-info-line',
		ink: '--hx-color-info'
	},
	waiting: {
		id: 'waiting',
		label: 'Waiting',
		tone: 'warning',
		color: '--hx-color-warning',
		soft: '--hx-color-warning-soft',
		line: '--hx-color-warning-line',
		ink: '--hx-color-warning-ink'
	},
	done: {
		id: 'done',
		label: 'Done',
		tone: 'success',
		color: '--hx-color-success',
		soft: '--hx-color-success-soft',
		line: '--hx-color-success-line',
		ink: '--hx-color-success'
	},
	failed: {
		id: 'failed',
		label: 'Failed',
		tone: 'error',
		color: '--hx-color-error',
		soft: '--hx-color-error-soft',
		line: '--hx-color-error-line',
		ink: '--hx-color-error-ink'
	},
	not_started: {
		id: 'not_started',
		label: 'Not started',
		tone: 'neutral',
		color: '--hx-color-chip-grey',
		soft: '--hx-color-surface',
		line: '--hx-color-border',
		ink: '--hx-color-chip-grey-text'
	},
	no_result: {
		id: 'no_result',
		label: 'No result',
		tone: 'neutral',
		color: '--hx-color-chip-grey',
		soft: '--hx-color-surface',
		line: '--hx-color-border',
		ink: '--hx-color-text-muted'
	}
} as const;

export const WORK_STATUS_IDS = Object.keys(WORK_STATUS_CATALOG) as readonly WorkStatusId[];

export const STATUS_PILL_TONES: ReadonlySet<StatusPillTone> = new Set([
	'neutral',
	'info',
	'success',
	'warning',
	'error',
	'recommended'
]);

const WORK_STATUS_ALIASES: Readonly<Record<string, WorkStatusId>> = {
	blocked: 'blocked',
	running: 'running',
	queued: 'queued',
	waiting: 'waiting',
	done: 'done',
	completed: 'done',
	failed: 'failed',
	not_started: 'not_started',
	'not-started': 'not_started',
	'not started': 'not_started',
	no_result: 'no_result',
	'no-result': 'no_result',
	'no result': 'no_result'
};

/** @pure Resolve a task/run status token or alias to its canonical catalog entry, or null if unlisted. */
export function resolveWorkStatus(raw: string): WorkStatusEntry | null {
	const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
	const id = WORK_STATUS_ALIASES[key];
	return id ? WORK_STATUS_CATALOG[id] : null;
}

/** @pure Return the exact { label, tone } props for StatusPill from a canonical status id. */
export function workStatusPill(status: WorkStatusId): StatusPillModel {
	const entry = WORK_STATUS_CATALOG[status];
	return { label: entry.label, tone: entry.tone };
}
