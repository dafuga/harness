export type WorkStatusId =
	| 'blocked'
	| 'running'
	| 'queued'
	| 'waiting'
	| 'done'
	| 'failed'
	| 'not_started'
	| 'no_result';

/** Matches StatusPill.svelte data-tone variants. */
export type StatusPillTone = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'recommended';

export interface WorkStatusEntry {
	readonly id: WorkStatusId;
	readonly label: string;
	readonly tone: StatusPillTone;
	/** Base Styles -> Colors token (--hx-color-*). */
	readonly color: `--hx-color-${string}`;
	/** Soft fill Styles -> Colors token (--hx-color-*). */
	readonly soft: `--hx-color-${string}`;
	/** Border Styles -> Colors token (--hx-color-*). */
	readonly line: `--hx-color-${string}`;
	/** Text Styles -> Colors token (--hx-color-*). */
	readonly ink: `--hx-color-${string}`;
}

export interface StatusPillModel {
	readonly label: string;
	readonly tone: StatusPillTone;
}
