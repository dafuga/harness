import { parseArgs } from 'node:util';

/** The flags of `harness test units`. */
export const unitFlags = {
	design: { type: 'boolean' },
	commit: { type: 'string' },
	base: { type: 'string' },
	against: { type: 'string' },
	target: { type: 'string', multiple: true },
	json: { type: 'boolean' },
	serve: { type: 'boolean' },
	dev: { type: 'boolean' },
	'later-preview': { type: 'boolean' },
	contexts: { type: 'string' },
	screenshots: { type: 'boolean' },
	bridge: { type: 'boolean' },
	share: { type: 'string' },
	light: { type: 'boolean' },
	workers: { type: 'string' },
	scope: { type: 'string' },
	status: { type: 'boolean' },
	list: { type: 'boolean' },
	full: { type: 'boolean' },
	trial: { type: 'boolean' },
	only: { type: 'string' },
	'units-file': { type: 'string' },
	changed: { type: 'string', multiple: true }
} as const;

/** Bare words are the part names of `--scope part`. */
export const parseUnitArgs = (args: string[]) =>
	parseArgs({ args, options: unitFlags, allowPositionals: true });
