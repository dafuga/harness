// @harness-uid u_kw7hf3onif
import { UI_SCREENSHOT_VIEWPORTS } from './factoryRunUiScreenshotProofCollect';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { renderPart, renderPartStates } from './factoryRunUiRender';

const rawShot = z.strictObject({
	width: z.number(),
	height: z.number(),
	bytes: z.string(),
	sha256: z.string()
});
const shot = z.strictObject({
	width: z.number(),
	height: z.number(),
	bytes: z.string(),
	sha256: z.string(),
	fullPage: rawShot.optional()
});
const errorResponse = z.strictObject({
	error: z.string().max(2048),
	stage: z.string().optional(),
	failedState: z.string().optional(),
	failedShots: z.array(shot).optional()
});
const response = z.union([z.strictObject({ shots: z.array(shot) }), errorResponse]);
const batchResponse = z.union([
	z.strictObject({
		stateShots: z.array(z.strictObject({ state: z.string(), shots: z.array(shot) }))
	}),
	errorResponse
]);

function checked(shots: z.infer<typeof shot>[]) {
	const sizes = UI_SCREENSHOT_VIEWPORTS.map(({ width, height }) => [width, height]);
	if (
		!isDeepStrictEqual(
			shots.map((s) => [s.width, s.height]),
			sizes
		)
	)
		throw Error('Incomplete capture');
	return shots.map((s) => {
		const bytes = Buffer.from(s.bytes, 'base64');
		const expected = { kind: 'image', width: s.width, height: s.height };
		if (
			!isDeepStrictEqual(mediaFacts(bytes, 'image/png'), expected) ||
			createHash('sha256').update(bytes).digest('hex') !== s.sha256
		)
			throw Error('Invalid capture');
		let fullPage: { width: number; height: number; bytes: Buffer; sha256: string } | undefined;
		if (s.fullPage) {
			const fullBytes = Buffer.from(s.fullPage.bytes, 'base64');
			const fullExpected = { kind: 'image', width: s.fullPage.width, height: s.fullPage.height };
			if (
				!isDeepStrictEqual(mediaFacts(fullBytes, 'image/png'), fullExpected) ||
				createHash('sha256').update(fullBytes).digest('hex') !== s.fullPage.sha256
			)
				throw Error('Invalid full-page capture');
			fullPage = { ...s.fullPage, bytes: fullBytes };
		}
		return { width: s.width, height: s.height, sha256: s.sha256, bytes, ...(fullPage ? { fullPage } : {}) };
	});
}

function readVerifiedJsonFile(filePath: string, metaPath: string, label: string): unknown {
	if (!existsSync(metaPath) || !existsSync(filePath)) {
		throw Error(`${label} transfer missing (${filePath})`);
	}
	const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as { bytes?: unknown; sha256?: unknown };
	const raw = readFileSync(filePath);
	if (typeof meta.bytes !== 'number' || raw.byteLength !== meta.bytes) {
		throw Error(`${label} truncated: expected ${String(meta.bytes)} bytes, got ${raw.byteLength}`);
	}
	const actualSha = createHash('sha256').update(raw).digest('hex');
	if (typeof meta.sha256 !== 'string' || actualSha !== meta.sha256) {
		throw Error(`${label} sha256 mismatch: expected ${String(meta.sha256)}, got ${actualSha}`);
	}
	return JSON.parse(raw.toString('utf8'));
}

async function attemptRaw(input: string, timeoutMs = 150000, maxBuffer = 24 * 1024 * 1024) {
	const worker = fileURLToPath(new URL('./factoryRunUiRender.ts', import.meta.url));
	const ioDir = mkdtempSync(join(tmpdir(), 'harness-ui-render-io-'));
	try {
		const reqBuf = Buffer.from(input, 'utf8');
		const reqSha = createHash('sha256').update(reqBuf).digest('hex');
		writeFileSync(join(ioDir, 'request.json'), reqBuf, { mode: 0o600 });
		writeFileSync(
			join(ioDir, 'request.meta.json'),
			JSON.stringify({ bytes: reqBuf.byteLength, sha256: reqSha }),
			{ mode: 0o600 }
		);
		const result = await new BoundedCommandAdapter().run(
			process.execPath,
			['--no-install', worker, '--io-dir', ioDir],
			{
				timeoutMs,
				maxBuffer,
				env: { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined }
			}
		);
		if (result.code !== 0) throw Error('Browser worker failed');
		const respPath = join(ioDir, 'response.json');
		const respMetaPath = join(ioDir, 'response.meta.json');
		if (existsSync(respPath) || existsSync(respMetaPath)) {
			return readVerifiedJsonFile(respPath, respMetaPath, 'Browser worker response');
		}
		if (result.stdout.byteLength > 0) {
			return JSON.parse(result.stdout.toString('utf8'));
		}
		throw Error(`Browser worker response transfer missing (${respPath})`);
	} finally {
		try {
			rmSync(ioDir, { recursive: true, force: true });
		} catch {
			/* ignore temp cleanup error */
		}
	}
}

async function attempt(input: string) {
	return response.parse(await attemptRaw(input));
}

async function attemptBatch(input: string) {
	return batchResponse.parse(await attemptRaw(input, 240000, 64 * 1024 * 1024));
}

function throwWorkerError(result: z.infer<typeof errorResponse>): never {
	const failedShots = result.failedShots?.map((s) => ({
		...s,
		bytes: Buffer.from(s.bytes, 'base64'),
		...(s.fullPage ? { fullPage: { ...s.fullPage, bytes: Buffer.from(s.fullPage.bytes, 'base64') } } : {})
	}));
	throw Object.assign(Error(result.error), {
		stage: result.stage,
		code: 'PART_REVIEW_FAILED',
		...(result.failedState ? { failedState: result.failedState } : {}),
		...(failedShots?.length ? { failedShots } : {})
	});
}

// Only a page-open timeout may retry, with the exact same bytes and a fresh browser.
export async function renderWorker(
	...[root, modules, part, mounted, state, designSpecs]: Parameters<typeof renderPart>
) {
	const input = JSON.stringify({
		root,
		modules: [...modules],
		part,
		mounted: {
			fixture: mounted.fixture,
			mount: 'mount' in mounted ? mounted.mount : undefined,
			allowEmpty: 'allowEmpty' in mounted ? mounted.allowEmpty : false,
			...('reach' in mounted && mounted.reach ? { reach: mounted.reach } : {}),
			...(mounted.filterRule ? { filterRule: mounted.filterRule } : {}),
			...(mounted.filterRules?.length ? { filterRules: mounted.filterRules } : {})
		},
		state,
		...(designSpecs ? { designSpecs } : {})
	});
	let result = await attempt(input);
	if (
		'error' in result &&
		result.stage === 'page-open' &&
		result.error === 'UI part verification timed out at page-open'
	)
		result = await attempt(input);
	if ('error' in result) throwWorkerError(result);
	return checked(result.shots);
}

export async function renderWorkerBatch(
	...[root, modules, part, stateMounts, designSpecs]: Parameters<typeof renderPartStates>
) {
	const input = JSON.stringify({
		root,
		modules: [...modules],
		part,
		stateMounts: stateMounts.map(({ state, mounted }) => ({
			state,
			mounted: {
				entry: mounted.entry,
				fixture: mounted.fixture,
				mount: 'mount' in mounted ? mounted.mount : undefined,
				allowEmpty: 'allowEmpty' in mounted ? mounted.allowEmpty : false,
				...('reach' in mounted && mounted.reach ? { reach: mounted.reach } : {}),
				...(mounted.filterRule ? { filterRule: mounted.filterRule } : {}),
				...(mounted.filterRules?.length ? { filterRules: mounted.filterRules } : {})
			}
		})),
		...(designSpecs ? { designSpecs } : {})
	});
	let result = await attemptBatch(input);
	if (
		'error' in result &&
		result.stage === 'page-open' &&
		result.error === 'UI part verification timed out at page-open'
	)
		result = await attemptBatch(input);
	if ('error' in result) throwWorkerError(result);
	return result.stateShots.map((entry) => ({
		state: entry.state,
		shots: checked(entry.shots)
	}));
}

export function render(...args: Parameters<typeof renderPart>) {
	return process.versions.bun && import.meta.url.endsWith('.ts')
		? renderWorker(...args)
		: renderPart(...args);
}

export function renderBatch(...args: Parameters<typeof renderPartStates>) {
	return process.versions.bun && import.meta.url.endsWith('.ts')
		? renderWorkerBatch(...args)
		: renderPartStates(...args);
}
