// Staged-bundle verification for the remote render runner: manifest
// and request hashes are recomputed with verifyUiPartProof, the bundle
// bytes must match exactly, and tester screenshots are relativized under
// the stage out dir with every digest rechecked.
import { lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
	localUiPartTesterHost,
	NEUTRAL_TEST_UI_PART_HOST,
	uiPartTesterHostRefusalReason
} from './factoryRunUiPartHost';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportFail,
	uiPartTransportSha256,
	verifyUiPartProof,
	UI_PART_REMOTE_STAGE_ROOT
} from './factoryRunUiPartTransport';
import type {
	UiPartTransportInput,
	UiPartTransportManifest
} from './factoryRunUiPartTransport.types';

const fail = uiPartTransportFail;
const requireRemote: typeof requireUiPartTransport = requireUiPartTransport;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const sha256 = uiPartTransportSha256;

export type UiPartRemoteShot = {
	path: string;
	width: number;
	height: number;
	sha256: string;
	[key: string]: unknown;
};

const SHOT_META_KEYS = [
	'targetKind',
	'targetId',
	'target',
	'state',
	'viewport',
	'bytes',
	'capturedAt',
	'capturedHost',
	'buildId',
	'projectId',
	'codeSha256',
	'planSha256',
	'fullPageWidth',
	'fullPageHeight',
	'fullPageSha256'
] as const;

function copyShotMeta(shot: Record<string, unknown>) {
	const extra: Record<string, unknown> = {};
	for (const key of SHOT_META_KEYS) {
		const value = shot[key];
		if (typeof value === 'string' || typeof value === 'number') extra[key] = value;
	}
	return extra;
}

function readJson(path: string, label: string): Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		fail(label + ' is not JSON');
	}
	requireRemote(isRecord(parsed), label + ' is not an object');
	return parsed;
}

function checkPlainFile(path: string, label: string) {
	const stats = lstatSync(path, { throwIfNoEntry: false });
	requireRemote(
		Boolean(stats) && stats!.isFile() && !stats!.isSymbolicLink(),
		label + ' is unsafe'
	);
}

function checkStageDir(stageDir: string, runId: string, attemptId?: string): string {
	const resolved = resolve(stageDir);
	const [cache, root] = UI_PART_REMOTE_STAGE_ROOT.split('/');
	if (attemptId !== undefined) {
		requireRemote(/^[a-f0-9]{8,32}$/.test(attemptId), 'Stage attempt id refused');
		requireRemote(basename(resolved) === `${runId}-${attemptId}`, 'Stage run id mismatch');
	} else {
		requireRemote(basename(resolved) === runId, 'Stage run id mismatch');
	}
	requireRemote(basename(dirname(resolved)) === root, 'Stage root refused');
	requireRemote(basename(dirname(dirname(resolved))) === cache, 'Stage root refused');
	const stats = lstatSync(resolved, { throwIfNoEntry: false });
	requireRemote(
		Boolean(stats) && stats!.isDirectory() && !stats!.isSymbolicLink(),
		'Stage dir is unsafe'
	);
	return resolved;
}

function checkManifest(
	raw: Record<string, unknown>,
	runId: string,
	expectedHost: string
): UiPartTransportManifest {
	requireRemote(raw['version'] === 1, 'Manifest version refused');
	requireRemote(Boolean(expectedHost) && raw['host'] === expectedHost, 'Manifest host refused');
	requireRemote(raw['runId'] === runId, 'Manifest run id mismatch');
	requireRemote(Array.isArray(raw['files']) && raw['files'].length > 0, 'Manifest files refused');
	return raw as unknown as UiPartTransportManifest;
}

function transportInput(request: Record<string, unknown>): UiPartTransportInput {
	return {
		part: request['part'] as string,
		target: request['target'] as string,
		planCommit: request['planCommit'] as string,
		planSha256: request['planSha256'] as string,
		...(request['planPath'] !== undefined ? { planPath: request['planPath'] as string } : {}),
		...(request['uiTheme'] !== undefined
			? { uiTheme: request['uiTheme'] as 'light' | 'dark' }
			: {}),
		'prepared-targets': request['prepared-targets'] as UiPartTransportInput['prepared-targets'],
		'judge-rows': request['judge-rows'] as UiPartTransportInput['judge-rows'],
		'ui-part-code': request['ui-part-code'] as string,
		'module-test-result': request[
			'module-test-result'
		] as UiPartTransportInput['module-test-result'],
		...(request['visualFixture'] !== undefined ? { visualFixture: request['visualFixture'] } : {}),
		...(request['state'] !== undefined ? { state: request['state'] as string } : {}),
		...(request['stateBatch'] !== undefined
			? { stateBatch: request['stateBatch'] as UiPartTransportInput['stateBatch'] }
			: {}),
		...(request['filterRules'] !== undefined
			? { filterRules: request['filterRules'] as UiPartTransportInput['filterRules'] }
			: {}),
		...(request['projectId'] !== undefined ? { projectId: request['projectId'] as string } : {})
	};
}

function verifyTransferChecksums(resolved: string): void {
	const transferPath = join(resolved, 'transfer.json');
	const stats = lstatSync(transferPath, { throwIfNoEntry: false });
	if (!stats) return;
	requireRemote(stats.isFile() && !stats.isSymbolicLink(), 'transfer.json is unsafe');
	const transfer = readJson(transferPath, 'Transfer');
	const files = transfer['files'];
	requireRemote(transfer['version'] === 1 && isRecord(files), 'Transfer metadata refused');
	for (const name of ['bundle.json', 'manifest.json', 'request.json'] as const) {
		const meta = files[name];
		requireRemote(
			isRecord(meta) && typeof meta['bytes'] === 'number' && typeof meta['sha256'] === 'string',
			`Transfer metadata missing for ${name}`
		);
		const filePath = join(resolved, name);
		checkPlainFile(filePath, name);
		const buf = readFileSync(filePath);
		requireRemote(
			buf.byteLength === meta['bytes'],
			`${name} transfer truncated: expected ${meta['bytes']} bytes, got ${buf.byteLength}`
		);
		const actualSha = sha256(buf);
		requireRemote(
			actualSha === meta['sha256'],
			`${name} transfer sha256 mismatch: expected ${meta['sha256']}, got ${actualSha}`
		);
	}
}

/** Load and hash-verify bundle+manifest+request from the isolated stage. */
export function loadUiPartRemoteStage(
	stageDir: string,
	pins: {
		planCommit: string;
		part: string;
		target: string;
		attemptId?: string;
		allowVitestTesterFallback?: boolean;
	}
) {
	const expectedHost =
		localUiPartTesterHost() ??
		(pins.allowVitestTesterFallback && process.env.VITEST === 'true'
			? NEUTRAL_TEST_UI_PART_HOST
			: undefined);
	requireRemote(
		Boolean(expectedHost),
		uiPartTesterHostRefusalReason() ?? 'UI rendering requires the configured remote render host'
	);
	const resolved = resolve(stageDir);
	verifyTransferChecksums(resolved);
	const manifestRaw = readJson(join(resolved, 'manifest.json'), 'Manifest');
	const runId = String(manifestRaw['runId'] ?? '');
	requireRemote(/^part-[a-f0-9]{12}$/.test(runId), 'Manifest run id refused');
	const manifest = checkManifest(manifestRaw, runId, expectedHost!);
	const stage = checkStageDir(resolved, runId, pins.attemptId);
	for (const name of ['bundle.json', 'manifest.json', 'request.json'])
		checkPlainFile(join(stage, name), name);
	const request = readJson(join(stage, 'request.json'), 'Request');
	const input = transportInput(request);
	requireRemote(
		isDeepStrictEqual(verifyUiPartProof(input, { host: expectedHost! }), manifest),
		'Manifest proof mismatch'
	);
	requireRemote(
		readFileSync(join(stage, 'bundle.json'), 'utf8') === input['ui-part-code'],
		'Bundle digest mismatch'
	);
	requireRemote(
		input.part === pins.part &&
			input.target === pins.target &&
			input.planCommit === pins.planCommit,
		'Remote pin mismatch'
	);
	return { stage, manifest, request };
}

/** Relativize tester screenshots under outDir, rechecking every digest. */
export function relativizeUiPartRemoteShots(outDir: string, raw: unknown): UiPartRemoteShot[] {
	requireRemote(Array.isArray(raw) && raw.length > 0, 'Tester proof lacks screenshots');
	return raw.map((shot) => {
		requireRemote(isRecord(shot), 'Tester screenshot is malformed');
		const { path, width, height, sha256: shotHash } = shot;
		requireRemote(
			typeof path === 'string' && typeof width === 'number' && typeof height === 'number',
			'Tester screenshot is malformed'
		);
		const rel = relative(outDir, path);
		requireRemote(/^part-[A-Za-z0-9]+\/[\w.-]+\.png$/.test(rel), 'Tester screenshot path refused');
		const file = join(outDir, rel);
		const stats = lstatSync(file, { throwIfNoEntry: false });
		requireRemote(
			Boolean(stats) && stats!.isFile() && !stats!.isSymbolicLink(),
			'Tester screenshot is unsafe'
		);
		requireRemote(sha256(readFileSync(file)) === shotHash, 'Tester screenshot digest mismatch');
		let fullRel: string | undefined;
		if (typeof shot['fullPagePath'] === 'string' && typeof shot['fullPageSha256'] === 'string') {
			const relFull = relative(outDir, shot['fullPagePath']);
			requireRemote(
				/^part-[A-Za-z0-9]+\/[\w.-]+-full\.png$/.test(relFull),
				'Tester full-page screenshot path refused'
			);
			const fullFile = join(outDir, relFull);
			const fullStats = lstatSync(fullFile, { throwIfNoEntry: false });
			requireRemote(
				Boolean(fullStats) && fullStats!.isFile() && !fullStats!.isSymbolicLink(),
				'Tester full-page screenshot is unsafe'
			);
			requireRemote(
				sha256(readFileSync(fullFile)) === shot['fullPageSha256'],
				'Tester full-page screenshot digest mismatch'
			);
			fullRel = relFull.split(sep).join('/');
		}
		return {
			...copyShotMeta(shot),
			path: rel.split(sep).join('/'),
			...(fullRel ? { fullPagePath: fullRel } : {}),
			width,
			height,
			sha256: String(shotHash)
		};
	});
}
