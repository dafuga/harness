#!/usr/bin/env bun
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { rollbackTrackerSpoke, switchTrackerSpoke } from './tracker-hub-migration/spokeSwitch';

function main(): void {
	const { values } = parseArgs({
		options: {
			config: { type: 'string' },
			url: { type: 'string' },
			'access-file': { type: 'string' },
			'clear-access-file': { type: 'boolean', default: false },
			'sync-secret-file': { type: 'string' },
			'node-scoped': { type: 'string' },
			tag: { type: 'string' },
			rollback: { type: 'string' },
			'dry-run': { type: 'boolean', default: false }
		},
		strict: true
	});

	const configPath = values.config ?? join(homedir(), '.config', 'harness', 'tracker.json');

	if (values.rollback) {
		const result = rollbackTrackerSpoke({
			configPath,
			backupPath: values.rollback,
			dryRun: values['dry-run']
		});
		console.log(JSON.stringify(result, null, 2));
		return;
	}

	if (!values.url) {
		throw new Error(
			'Usage: bun scripts/tracker-spoke-switch.ts --url <https://...> [--config <path>] [--access-file <path> | --clear-access-file] [--sync-secret-file <path>] [--node-scoped true|false] [--dry-run]'
		);
	}

	const nodeScoped = parseOptionalBoolean(values['node-scoped']);
	const result = switchTrackerSpoke({
		configPath,
		url: values.url,
		accessFile: values['access-file'],
		clearAccessFile: values['clear-access-file'],
		syncSecretFile: values['sync-secret-file'],
		nodeScoped,
		tag: values.tag,
		dryRun: values['dry-run']
	});
	console.log(JSON.stringify(result, null, 2));
}

function parseOptionalBoolean(raw: string | undefined): boolean | undefined {
	if (raw === undefined) return undefined;
	if (raw === 'true') return true;
	if (raw === 'false') return false;
	throw new TypeError('--node-scoped must be "true" or "false"');
}

main();
