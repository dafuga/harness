// Remote entry on the render host, invoked only by the fixed transport argv:
//   bun factoryRunUiPartRemote.ts --stage <stage> --plan-commit <pin>
//     --part <part> --target <target>
// Reads bundle+manifest+request from the isolated stage, re-verifies every
// hash via verifyUiPartProof, runs the real UI part tester (Chromium only
// on this host) and writes out/result.json with relativized screenshot
// paths. Refuses non-render hosts, META_API_KEY, tampered bundles and wrong
// pins; never runs arbitrary commands and never deletes outside the stage.
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runUiPartTester } from './factoryRunUiPartTester';
import { isUiPartTesterHost, uiPartTesterHostRefusalReason } from './factoryRunUiPartHost';
import { isUiPartTransportRecord, requireUiPartTransport } from './factoryRunUiPartTransport';
import { redactUiPartTransportText } from './factoryRunUiPartTransportExecute';
import { loadUiPartRemoteStage, relativizeUiPartRemoteShots } from './factoryRunUiPartRemoteStage';
import type { UiPartRemoteShot } from './factoryRunUiPartRemoteStage';

const requireRemote: typeof requireUiPartTransport = requireUiPartTransport;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;

export type { UiPartRemoteShot } from './factoryRunUiPartRemoteStage';
export type UiPartRemoteTester = (
	root: string,
	request: Record<string, unknown>,
	outDir: string
) => Promise<Record<string, unknown>>;
export type UiPartRemoteOutcome = {
	ok: true;
	passed: true;
	part: string;
	target: string;
	planCommit: string;
	planSha256: string;
	codeSha256: string;
	rowSha256: string;
	visualFixtureSha256?: string;
	stateSha256?: string;
	stateBatchSha256?: string;
	projectIdSha256?: string;
	screenshots: UiPartRemoteShot[];
};
export type UiPartRemoteArgs = {
	stageDir: string;
	planCommit: string;
	part: string;
	target: string;
	attemptId?: string;
};

const flags: Record<string, keyof UiPartRemoteArgs> = {
	'--stage': 'stageDir',
	'--plan-commit': 'planCommit',
	'--part': 'part',
	'--target': 'target',
	'--attempt-id': 'attemptId'
};

/** Parse the exact fixed CLI pins. Unknown, duplicate or missing flags refuse. */
export function parseUiPartRemoteArgs(argv: string[]): UiPartRemoteArgs {
	requireRemote(
		Array.isArray(argv) && (argv.length === 8 || argv.length === 10),
		'Remote arguments refused'
	);
	const out = {} as UiPartRemoteArgs;
	for (let index = 0; index < argv.length; index += 2) {
		const key = flags[argv[index]];
		const value = argv[index + 1];
		requireRemote(key !== undefined && !out[key], 'Remote arguments refused');
		requireRemote(
			typeof value === 'string' &&
				value.length > 0 &&
				![...value].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127),
			'Remote arguments refused'
		);
		out[key] = value;
	}
	requireRemote(
		Boolean(out.stageDir && out.planCommit && out.part && out.target),
		'Remote arguments refused'
	);
	if (out.attemptId !== undefined) {
		requireRemote(/^[a-f0-9]{8,32}$/.test(out.attemptId), 'Remote attempt id refused');
	}
	return out;
}

/** Verify the staged bundle and run the tester. Root is the remote repo checkout. */
export async function runUiPartRemoteStage(options: {
	stageDir: string;
	repoRoot: string;
	planCommit: string;
	part: string;
	target: string;
	attemptId?: string;
	tester: UiPartRemoteTester;
	env?: Record<string, string | undefined>;
	isTesterHost?: () => boolean;
}): Promise<UiPartRemoteOutcome> {
	const env = options.env ?? process.env;
	requireRemote(!env['META_API_KEY'], 'META_API_KEY must be unset (subscription only)');
	requireRemote(
		(options.isTesterHost ?? isUiPartTesterHost)(),
		uiPartTesterHostRefusalReason() ?? 'UI rendering requires the configured remote render host'
	);
	const repoRoot = resolve(options.repoRoot);
	const rootStats = lstatSync(repoRoot, { throwIfNoEntry: false });
	requireRemote(Boolean(rootStats) && rootStats!.isDirectory(), 'Repo root is unsafe');
	const { stage, manifest, request } = loadUiPartRemoteStage(options.stageDir, {
		...options,
		allowVitestTesterFallback: Boolean(options.isTesterHost)
	});
	const outDir = join(stage, 'out');
	requireRemote(!existsSync(outDir), 'Remote out dir already exists');
	mkdirSync(outDir);
	const result = await options.tester(repoRoot, request, outDir);
	requireRemote(
		isRecord(result) && result['ok'] === true && result['passed'] === true,
		'Tester proof did not pass'
	);
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireRemote(result[key] === manifest[key], 'Tester proof mismatch: ' + key);
	const written: UiPartRemoteOutcome = {
		ok: true,
		passed: true,
		part: manifest.part,
		target: manifest.target,
		planCommit: manifest.planCommit,
		planSha256: manifest.planSha256,
		codeSha256: manifest.codeSha256,
		rowSha256: manifest.rowSha256,
		...(manifest.visualFixtureSha256 ? { visualFixtureSha256: manifest.visualFixtureSha256 } : {}),
		...(manifest.stateSha256 ? { stateSha256: manifest.stateSha256 } : {}),
		...(manifest.stateBatchSha256 ? { stateBatchSha256: manifest.stateBatchSha256 } : {}),
		...(manifest.projectIdSha256 ? { projectIdSha256: manifest.projectIdSha256 } : {}),
		screenshots: relativizeUiPartRemoteShots(outDir, result['screenshots'])
	};
	writeFileSync(join(outDir, 'result.json'), JSON.stringify(written, null, 2) + '\n', {
		flag: 'wx',
		mode: 0o600
	});
	return written;
}

const REMOTE_STAGES = new Set([
	'input',
	'schema',
	'proof',
	'bundle',
	'compile',
	'host',
	'remote-runner',
	'render'
]);

/** Format a remote runner failure with its tester stage and a short redacted reason. */
export function formatUiPartRemoteFailure(error: unknown): string {
	const rawStage = error instanceof Error ? (error as { stage?: unknown }).stage : undefined;
	const stage = typeof rawStage === 'string' && REMOTE_STAGES.has(rawStage) ? rawStage : undefined;
	const reason = error instanceof Error ? redactUiPartTransportText(error.message) : '';
	const prefix = stage ? `UI part remote failed [stage=${stage}]` : 'UI part remote failed';
	return reason ? `${prefix}: ${reason}` : prefix;
}

if (import.meta.main) {
	try {
		const args = parseUiPartRemoteArgs(process.argv.slice(2));
		await runUiPartRemoteStage({ ...args, repoRoot: process.cwd(), tester: runUiPartTester });
	} catch (error) {
		process.stderr.write(formatUiPartRemoteFailure(error) + '\n');
		process.exit(1);
	}
}
