// Plan execution through an injected runner plus strict returned-proof
// verification. Without a runner this refuses instead of going live.
import { existsSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest,
	uiPartTransportFail,
	uiPartTransportSha256,
	UI_PART_TRANSPORT_HOST
} from './factoryRunUiPartTransport';
import type {
	UiPartTransportManifest,
	UiPartTransportOutcome,
	UiPartTransportPlan,
	UiPartTransportRunner,
	UiPartTransportStepResult
} from './factoryRunUiPartTransport.types';

const fail = uiPartTransportFail;
const sha256 = uiPartTransportSha256;
const digest = uiPartTransportDigest;
const isRecord: typeof isUiPartTransportRecord = isUiPartTransportRecord;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

function checkPlan(plan: UiPartTransportPlan) {
	requireTransport(isRecord(plan), 'Transport plan is not an object');
	requireTransport(plan.manifest?.host === UI_PART_TRANSPORT_HOST, 'Transport host refused');
	requireTransport(digest.test(String(plan.manifest?.codeSha256)), 'Transport manifest refused');
	checkUiPartTransportStageDir(plan.stageDir);
	checkUiPartTransportLocalRepoRoot(plan.localRepoRoot);
	checkUiPartTransportRepoDir(plan.remoteRepoDir);
	requireTransport(Array.isArray(plan.steps) && plan.steps.length === 6, 'Transport steps refused');
	for (const step of plan.steps) {
		const prefix = ['tracker', 'host-work', 'ssh', UI_PART_TRANSPORT_HOST, '--'];
		requireTransport(
			Array.isArray(step.argv) && prefix.every((value, index) => step.argv[index] === value),
			'Transport argv host refused'
		);
		requireTransport(!step.argv.some((arg) => arg === '--delete'), 'Delete flag refused');
		requireTransport(
			!step.argv.some((arg) => arg === '--force' || arg === '-f'),
			'Force flag refused'
		);
	}
}

function verifyReturned(plan: UiPartTransportPlan): Record<string, unknown> {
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
	}
	return result;
}

/**
 * Run a built plan through an injected runner, then strictly re-verify the
 * returned proof hashes. Without a runner this refuses instead of going live.
 * Stops at the first failed step; later steps (incl. cleanup) do not run.
 */
export async function executeUiPartTransport(
	plan: UiPartTransportPlan,
	run?: UiPartTransportRunner,
	options: { env?: Record<string, string | undefined> } = {}
): Promise<UiPartTransportOutcome> {
	checkPlan(plan);
	requireTransport(typeof run === 'function', 'Live runner not provided; plan is dry-run only');
	const env = options.env ?? process.env;
	requireTransport(!env['META_API_KEY'], 'META_API_KEY must be unset (subscription only)');
	const steps: UiPartTransportStepResult[] = [];
	for (const step of plan.steps) {
		const result = await run([...step.argv]);
		steps.push({ id: step.id, ...result });
		requireTransport(result.exitCode === 0, 'Transport step failed: ' + step.id);
	}
	const proof = verifyReturned(plan);
	return { manifest: plan.manifest, steps, proof };
}

import {
	checkUiPartTransportLocalRepoRoot,
	checkUiPartTransportRepoDir,
	checkUiPartTransportStageDir
} from './factoryRunUiPartTransportPlan';
const RETURNED_BOUND_DIGESTS = ['visualFixtureSha256', 'stateSha256', 'projectIdSha256'] as const;

/** Verify returned proof digests match the staged manifest. */
export function verifyUiPartReturnedProof(
	manifest: UiPartTransportManifest,
	proof: Record<string, unknown>
): void {
	requireTransport(isRecord(proof), 'Returned result is not an object');
	requireTransport(proof['ok'] === true && proof['passed'] === true, 'Returned proof did not pass');
	for (const key of ['part', 'target', 'planSha256', 'codeSha256', 'rowSha256'] as const)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
	for (const key of RETURNED_BOUND_DIGESTS)
		requireTransport(proof[key] === manifest[key], 'Returned proof mismatch: ' + key);
}

export function checkShotBoundMeta(
	shot: Record<string, unknown>,
	manifest: UiPartTransportPlan['manifest']
) {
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
