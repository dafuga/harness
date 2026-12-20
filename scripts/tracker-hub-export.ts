#!/usr/bin/env bun
import { parseArgs } from 'node:util';
import { exportTrackerHubBundle } from './tracker-hub-migration/exportBundle';
import {
	importTrackerHubBundle,
	verifyTrackerHubBundle
} from './tracker-hub-migration/importBundle';
import { uploadTrackerHubBundle } from './tracker-hub-migration/uploadBundle';

async function runStandaloneAction(
	values: {
		'verify-only'?: boolean;
		'upload-url'?: string;
		'import-into'?: string;
		db?: string;
		out?: string;
		json?: boolean;
	},
	importToken: string
): Promise<boolean> {
	if (values['verify-only']) {
		if (!values.out) throw new Error('--out <bundle-dir> is required with --verify-only');
		const manifest = verifyTrackerHubBundle(values.out);
		printOutput(Boolean(values.json), { verified: true, manifest });
		return true;
	}
	if (values['upload-url'] && !values.db) {
		if (!values.out) throw new Error('--out <bundle-dir> is required with --upload-url');
		if (!importToken) {
			throw new Error('--import-token or TRACKER_HUB_IMPORT_TOKEN is required with --upload-url');
		}
		const uploaded = await uploadTrackerHubBundle(values.out, {
			url: values['upload-url'],
			token: importToken
		});
		printOutput(Boolean(values.json), uploaded);
		if (!uploaded.verification.ok) process.exitCode = 1;
		return true;
	}
	if (values['import-into'] && !values.db) {
		if (!values.out) throw new Error('--out <bundle-dir> is required with --import-into');
		const result = importTrackerHubBundle(values.out, values['import-into']);
		printOutput(Boolean(values.json), result);
		if (!result.verification.ok) process.exitCode = 1;
		return true;
	}
	return false;
}

async function runDbExport(
	values: {
		db?: string;
		out?: string;
		'chunk-size'?: string;
		'include-spoke-cursors'?: boolean;
		'import-into'?: string;
		'upload-url'?: string;
		json?: boolean;
	},
	importToken: string
): Promise<void> {
	if (!values.db || !values.out) {
		throw new Error(
			'Usage: bun scripts/tracker-hub-export.ts --db <tracker.db> --out <bundle-dir>'
		);
	}
	if (values['upload-url'] && !importToken) {
		throw new Error('--import-token or TRACKER_HUB_IMPORT_TOKEN is required with --upload-url');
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
	const uploaded = values['upload-url']
		? await uploadTrackerHubBundle(values.out, { url: values['upload-url'], token: importToken })
		: undefined;
	printOutput(
		Boolean(values.json),
		imported || uploaded
			? {
					exported,
					...(imported ? { imported } : {}),
					...(uploaded ? { uploaded } : {})
				}
			: exported
	);
	if ((imported && !imported.verification.ok) || (uploaded && !uploaded.verification.ok)) {
		process.exitCode = 1;
	}
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: {
			db: { type: 'string' },
			out: { type: 'string' },
			'chunk-size': { type: 'string' },
			'include-spoke-cursors': { type: 'boolean', default: false },
			'verify-only': { type: 'boolean', default: false },
			'import-into': { type: 'string' },
			'upload-url': { type: 'string' },
			'import-token': { type: 'string' },
			json: { type: 'boolean', default: false }
		},
		strict: true
	});
	const importToken = values['import-token'] ?? process.env.TRACKER_HUB_IMPORT_TOKEN ?? '';
	if (await runStandaloneAction(values, importToken)) return;
	await runDbExport(values, importToken);
}

function printOutput(asJson: boolean, payload: unknown): void {
	if (asJson) {
		console.log(JSON.stringify(payload, null, 2));
		return;
	}
	console.log(JSON.stringify(payload, null, 2));
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
