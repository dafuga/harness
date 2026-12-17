#!/usr/bin/env bun
import { parseArgs } from 'node:util';
import { exportTrackerHubBundle } from './tracker-hub-migration/exportBundle';
import {
	importTrackerHubBundle,
	verifyTrackerHubBundle
} from './tracker-hub-migration/importBundle';

function main(): void {
	const { values } = parseArgs({
		options: {
			db: { type: 'string' },
			out: { type: 'string' },
			'chunk-size': { type: 'string' },
			'include-spoke-cursors': { type: 'boolean', default: false },
			'verify-only': { type: 'boolean', default: false },
			'import-into': { type: 'string' },
			json: { type: 'boolean', default: false }
		},
		strict: true
	});

	if (values['verify-only']) {
		if (!values.out) throw new Error('--out <bundle-dir> is required with --verify-only');
		const manifest = verifyTrackerHubBundle(values.out);
		printOutput(values.json, { verified: true, manifest });
		return;
	}

	if (values['import-into'] && !values.db) {
		if (!values.out) throw new Error('--out <bundle-dir> is required with --import-into');
		const result = importTrackerHubBundle(values.out, values['import-into']);
		printOutput(values.json, result);
		if (!result.verification.ok) process.exitCode = 1;
		return;
	}

	if (!values.db || !values.out) {
		throw new Error(
			'Usage: bun scripts/tracker-hub-export.ts --db <tracker.db> --out <bundle-dir>'
		);
	}

	const chunkSize = values['chunk-size'] ? Number(values['chunk-size']) : undefined;
	const exported = exportTrackerHubBundle({
		sourceDbPath: values.db,
		outputDir: values.out,
		chunkSize,
		includeSpokeCursors: values['include-spoke-cursors']
	});

	const imported = values['import-into']
		? importTrackerHubBundle(values.out, values['import-into'])
		: undefined;

	printOutput(values.json, imported ? { exported, imported } : exported);
	if (imported && !imported.verification.ok) process.exitCode = 1;
}

function printOutput(asJson: boolean, payload: unknown): void {
	if (asJson) {
		console.log(JSON.stringify(payload, null, 2));
		return;
	}
	console.log(JSON.stringify(payload, null, 2));
}

main();
