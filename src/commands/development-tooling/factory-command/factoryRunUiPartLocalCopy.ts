import {
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { ReturnedShot } from './factoryRunUiPartLocalRunner.types';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest,
	uiPartTransportSha256
} from './factoryRunUiPartTransport';
import type { UiPartTransportPlan } from './factoryRunUiPartTransport.types';
import { checkShotBoundMeta, verifyUiPartReturnedProof } from './factoryRunUiPartTransportExecute';

const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;
const sha256 = uiPartTransportSha256;

const RETURNED_META_KEYS = [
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

function returnedShotMeta(shot: Record<string, unknown>) {
	const extra: Record<string, unknown> = {};
	for (const key of RETURNED_META_KEYS) {
		const value = shot[key];
		if (typeof value === 'string' || typeof value === 'number') extra[key] = value;
	}
	return extra;
}

function copyFullPageShot(
	returned: string,
	groupDir: string,
	shot: Record<string, unknown>
): string | undefined {
	if (typeof shot['fullPagePath'] !== 'string' || typeof shot['fullPageSha256'] !== 'string') {
		return undefined;
	}
	const fullBytes = readFileSync(join(returned, shot['fullPagePath']));
	requireTransport(
		sha256(fullBytes) === shot['fullPageSha256'],
		'Returned full-page screenshot digest mismatch'
	);
	const destFull = join(groupDir, basename(shot['fullPagePath']));
	writeFileSync(destFull, fullBytes, { flag: 'wx' });
	requireTransport(
		sha256(readFileSync(destFull)) === shot['fullPageSha256'],
		'Copied full-page screenshot digest mismatch'
	);
	return destFull;
}

export function copyReturnedUiPartShots(
	plan: UiPartTransportPlan,
	proof: Record<string, unknown>,
	outDir: string
) {
	verifyUiPartReturnedProof(plan.manifest, proof);
	const returned = join(plan.stageDir, 'returned');
	mkdirSync(outDir, { recursive: true });
	requireTransport(lstatSync(outDir).isDirectory(), 'Run directory is unsafe');
	const raw = proof['screenshots'];
	requireTransport(Array.isArray(raw) && raw.length > 0, 'Returned proof lacks screenshots');
	const base = {
		host: plan.manifest.host,
		planCommit: plan.manifest.planCommit,
		part: proof['part'],
		target: proof['target'],
		planSha256: proof['planSha256'],
		codeSha256: proof['codeSha256'],
		rowSha256: proof['rowSha256'],
		...(plan.manifest.visualFixtureSha256 ? { visualFixtureSha256: plan.manifest.visualFixtureSha256 } : {}),
		...(plan.manifest.stateSha256 ? { stateSha256: plan.manifest.stateSha256 } : {}),
		...(plan.manifest.stateBatchSha256 ? { stateBatchSha256: plan.manifest.stateBatchSha256 } : {}),
		...(plan.manifest.projectIdSha256 ? { projectIdSha256: plan.manifest.projectIdSha256 } : {})
	};
	const groups = new Map<string, { dir: string; shots: ReturnedShot[] }>();
	const screenshots: ReturnedShot[] = raw.map((shot) => {
		requireTransport(isUiPartTransportRecord(shot), 'Returned screenshot is malformed');
		checkShotBoundMeta(shot, plan.manifest);
		const { path, width, height, sha256: shotHash } = shot;
		requireTransport(
			typeof path === 'string' &&
				typeof width === 'number' &&
				typeof height === 'number' &&
				uiPartTransportDigest.test(String(shotHash)),
			'Returned screenshot is malformed'
		);
		const bytes = readFileSync(join(returned, path));
		requireTransport(sha256(bytes) === shotHash, 'Returned screenshot digest mismatch');
		const groupKey = dirname(path);
		let group = groups.get(groupKey);
		if (!group) {
			group = { dir: mkdtempSync(join(outDir, 'part-')), shots: [] };
			groups.set(groupKey, group);
		}
		const dest = join(group.dir, basename(path));
		writeFileSync(dest, bytes, { flag: 'wx' });
		requireTransport(sha256(readFileSync(dest)) === shotHash, 'Copied screenshot digest mismatch');
		const destFull = copyFullPageShot(returned, group.dir, shot);
		const copied: ReturnedShot = {
			...returnedShotMeta(shot),
			path: dest,
			...(destFull ? { fullPagePath: destFull } : {}),
			width,
			height,
			sha256: String(shotHash)
		};
		group.shots.push(copied);
		return copied;
	});
	for (const group of groups.values()) {
		writeFileSync(
			join(group.dir, basename(String(base.target), '.svelte') + '.json'),
			JSON.stringify({ ...base, screenshots: group.shots }, null, 2),
			{ flag: 'wx' }
		);
	}
	return { ok: true as const, passed: true as const, ...base, screenshots };
}

export function copyFailedUiPartShots(stageDir: string, outDir: string): void {
	const returned = join(stageDir, 'returned');
	if (!existsSync(returned)) return;
	for (const name of readdirSync(returned)) {
		if (name !== 'failed-states' && !name.startsWith('failed-')) continue;
		mkdirSync(outDir, { recursive: true });
		cpSync(join(returned, name), join(outDir, name), { recursive: true, force: true });
	}
}
