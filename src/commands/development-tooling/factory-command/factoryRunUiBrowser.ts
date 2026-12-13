// @harness-uid u_kw7hf3onif
import { UI_SCREENSHOT_VIEWPORTS } from './factoryRunUiScreenshotProofCollect';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { renderPart } from './factoryRunUiRender';

const shot = z.strictObject({
	width: z.number(),
	height: z.number(),
	bytes: z.string(),
	sha256: z.string()
});
const response = z.union([
	z.strictObject({ shots: z.array(shot) }),
	z.strictObject({
		error: z.string().max(512),
		stage: z.string().optional(),
		failedShots: z.array(shot).optional()
	})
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
		return { ...s, bytes };
	});
}

async function attempt(input: string) {
	const worker = fileURLToPath(new URL('./factoryRunUiRender.ts', import.meta.url));
	const result = await new BoundedCommandAdapter().run(process.execPath, ['--no-install', worker], {
		input,
		timeoutMs: 150000,
		maxBuffer: 24 * 1024 * 1024,
		env: { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined }
	});
	if (result.code !== 0) throw Error('Browser worker failed');
	return response.parse(JSON.parse(result.stdout.toString('utf8')));
}

// Only a page-open timeout may retry, with the exact same bytes and a fresh browser.
export async function renderWorker(
	...[root, modules, part, mounted, state, designSpecs]: Parameters<typeof renderPart>
) {
	const input = JSON.stringify({
		root,
		modules: [...modules],
		part,
		mounted: { fixture: mounted.fixture, mount: mounted.mount, allowEmpty: mounted.allowEmpty },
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
	if ('error' in result) {
		const failedShots = result.failedShots?.map((s) => ({
			...s,
			bytes: Buffer.from(s.bytes, 'base64')
		}));
		throw Object.assign(Error(result.error), {
			stage: result.stage,
			code: 'PART_REVIEW_FAILED',
			...(failedShots?.length ? { failedShots } : {})
		});
	}
	return checked(result.shots);
}

export function render(...args: Parameters<typeof renderPart>) {
	return process.versions.bun && import.meta.url.endsWith('.ts')
		? renderWorker(...args)
		: renderPart(...args);
}
