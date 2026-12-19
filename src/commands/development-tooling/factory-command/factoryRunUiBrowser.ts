// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { PNG } from 'pngjs';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { mediaFacts } from '../../../utils/verification-evidence/mediaFacts';
import { renderPart } from './factoryRunUiRender';

const shot = z.strictObject({
	width: z.number(),
	height: z.number(),
	bytes: z.string(),
	sha256: z.string(),
	bounds: z
		.strictObject({
			x: z.number(),
			y: z.number(),
			width: z.number().positive(),
			height: z.number().positive()
		})
		.optional()
});
const response = z.union([
	z.strictObject({ shots: z.array(shot) }),
	z.strictObject({ error: z.string().max(256), stage: z.string().optional() })
]);

function checked(shots: z.infer<typeof shot>[], fixture: boolean) {
	const sizes = fixture
		? [
				[1440, 900],
				[768, 1024],
				[390, 844]
			]
		: [
				[1440, 844],
				[390, 844]
			];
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
	...[root, modules, part, mounted]: Parameters<typeof renderPart>
) {
	const input = JSON.stringify({
		root,
		modules: [...modules],
		part,
		mounted: { fixture: mounted.fixture, mount: mounted.mount, pageSlot: mounted.pageSlot }
	});
	let result = await attempt(input);
	if (
		'error' in result &&
		result.stage === 'page-open' &&
		result.error === 'UI part verification timed out at page-open'
	)
		result = await attempt(input);
	if ('error' in result)
		throw Object.assign(Error(result.error), { stage: result.stage, code: 'PART_REVIEW_FAILED' });
	return checked(result.shots, mounted.fixture || !!mounted.pageSlot);
}

export function render(...args: Parameters<typeof renderPart>) {
	return process.versions.bun && import.meta.url.endsWith('.ts')
		? renderWorker(...args)
		: renderPart(...args);
}

export function matchesSlot(
	bytes: Buffer,
	reference: Buffer,
	{ width, height }: { width: number; height: number },
	bounds: NonNullable<z.infer<typeof shot>['bounds']>
) {
	const expected = PNG.sync.read(reference).data;
	const actual = PNG.sync.read(bytes).data;
	// The tester deliberately hides shell chrome. Compare only the visible page slot.
	const left = Math.max(0, Math.ceil(bounds.x)),
		right = Math.min(width, Math.floor(bounds.x + bounds.width));
	const top = Math.max(0, Math.ceil(bounds.y)),
		bottom = Math.min(height, Math.floor(bounds.y + bounds.height));
	if (right <= left || bottom <= top) return false;
	for (let y = top; y < bottom; y++) {
		const start = 4 * (y * width + left),
			end = 4 * (y * width + right);
		if (!actual.subarray(start, end).equals(expected.subarray(start, end))) return false;
	}
	return true;
}
