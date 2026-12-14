import { existsSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest,
	uiPartTransportFail,
	uiPartTransportSha256
} from './factoryRunUiPartTransport';
import type { UiPartTransportManifest, UiPartTransportPlan } from './factoryRunUiPartTransport.types';

const fail = uiPartTransportFail;
const sha256 = uiPartTransportSha256;
const digest = uiPartTransportDigest;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

export function verifyReturnedTransportResult(plan: UiPartTransportPlan): Record<string, unknown> {
	const returned = join(plan.stageDir, 'returned');
	const resultPath = join(returned, 'result.json');
	requireTransport(existsSync(resultPath), 'Missing returned result');
	let result: unknown;
	try {
		result = JSON.parse(readFileSync(resultPath, 'utf8'));
	} catch {
		fail('Returned result is not JSON');
	}
	requireTransport(isRecord(result), 'Returned result is not an object');
	requireTransport(
		result['ok'] === true && result['passed'] === true,
		'Returned proof did not pass'
	);
	const { manifest } = plan;
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireTransport(result[key] === manifest[key], 'Returned proof mismatch: ' + key);
	const shots = result['screenshots'];
	requireTransport(Array.isArray(shots) && shots.length > 0, 'Returned proof lacks screenshots');
	for (const shot of shots) {
		requireTransport(isRecord(shot), 'Returned screenshot is malformed');
		const { path, sha256: shotHash } = shot;
		requireTransport(
			typeof path === 'string' &&
				/^part-[A-Za-z0-9]+\/[\w.-]+\.png$/.test(path) &&
				digest.test(String(shotHash)),
			'Returned screenshot path refused'
		);
		const file = join(returned, path);
		requireTransport(
			file.startsWith(returned + sep) && existsSync(file),
			'Returned screenshot missing'
		);
		requireTransport(
			sha256(readFileSync(file)) === shotHash,
			'Returned screenshot digest mismatch'
		);
		if (shot['fullPagePath'] !== undefined) {
			const fullPath = shot['fullPagePath'];
			const fullHash = shot['fullPageSha256'];
			requireTransport(
				typeof fullPath === 'string' &&
					/^part-[A-Za-z0-9]+\/[\w.-]+-full\.png$/.test(fullPath) &&
					digest.test(String(fullHash)),
				'Returned full-page screenshot path refused'
			);
			const fullFile = join(returned, fullPath);
			requireTransport(
				fullFile.startsWith(returned + sep) && existsSync(fullFile),
				'Returned full-page screenshot missing'
			);
			requireTransport(
				sha256(readFileSync(fullFile)) === fullHash,
				'Returned full-page screenshot digest mismatch'
			);
		}
	}
	return result;
}

export function redactUiPartTransportText(raw: string): string {
	const clean = raw
		.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED]')
		.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '[REDACTED]')
		.replace(/\bMETA_API_KEY\b/g, '[REDACTED]')
		.replace(/\b(api[_-]?key\s*[:=]\s*)\S+/gi, '$1[REDACTED]')
		.replace(/\b(bearer\s+)[A-Za-z0-9._-]{6,}/gi, '$1[REDACTED]')
		.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
		.replace(/\s+/g, ' ')
		.trim();
	return clean.length > 600 ? clean.slice(0, 597) + '...' : clean;
}

const RETURNED_BOUND_DIGESTS = [
	'visualFixtureSha256',
	'stateSha256',
	'stateBatchSha256',
	'projectIdSha256'
] as const;

/** Verify returned proof digests match the staged manifest. */
export function verifyUiPartReturnedProof(
	manifest: UiPartTransportManifest,
	proof: Record<string, unknown>
): void {
	requireTransport(isRecord(proof), 'Returned result is not an object');
	requireTransport(proof['ok'] === true && proof['passed'] === true, 'Returned proof did not pass');
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
	if (proof['planCommit'] !== undefined) {
		requireTransport(
			proof['planCommit'] === manifest.planCommit,
			'Returned proof mismatch: planCommit'
		);
	}
	for (const key of RETURNED_BOUND_DIGESTS)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
}

export function checkShotBoundMeta(
	shot: Record<string, unknown>,
	manifest: UiPartTransportPlan['manifest']
) {
	if ('codeSha256' in shot && shot['codeSha256'] !== undefined) {
		requireTransport(
			shot['codeSha256'] === manifest.codeSha256,
			'Returned screenshot codeSha256 mismatch'
		);
	}
	if ('planSha256' in shot && shot['planSha256'] !== undefined) {
		requireTransport(
			shot['planSha256'] === manifest.planSha256,
			'Returned screenshot planSha256 mismatch'
		);
	}
	if (manifest.stateSha256 && 'state' in shot)
		requireTransport(
			typeof shot['state'] === 'string' && sha256(shot['state']) === manifest.stateSha256,
			'Returned screenshot state mismatch'
		);
	if (manifest.projectIdSha256 && 'projectId' in shot)
		requireTransport(
			typeof shot['projectId'] === 'string' &&
				sha256(shot['projectId']) === manifest.projectIdSha256,
			'Returned screenshot projectId mismatch'
		);
}
