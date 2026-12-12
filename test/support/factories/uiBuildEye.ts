import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, vi } from 'vitest';
import { git } from './factoryDesignRepo';
import { publicUi } from './uiPlanProject';
import type { verifyInitialResume } from './uiBuildDesign';
const ref = 'refs/heads/build/testitem';
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export const rendered = vi.fn();
export function fakeBrowser() {
	rendered();
	let dimensions = { width: 0, height: 0 };
	const page = {
		on: vi.fn(),
		goto: vi.fn(),
		setViewportSize: (size: typeof dimensions) => {
			dimensions = size;
		},
		locator: () => ({
			evaluateAll: (_fn: unknown, part: string | { part: string }) => [
				{
					part: typeof part === 'string' ? part : part.part,
					visible: true,
					meaningful: true,
					fits: true
				}
			]
		}),
		screenshot: () => partImage(dimensions, rendered.mock.calls.length)
	};
	const context = { newPage: async () => page, route: vi.fn(), close: vi.fn() };
	return { newContext: async () => context, close: vi.fn() };
}
let blank = false;
function partImage(dimensions: { width: number; height: number }, seed: number) {
	const image = new PNG({ ...dimensions, fill: true });
	if (!blank || dimensions.width !== 390)
		for (let i = 3; i < 4 * (12 + seed) * dimensions.width; i += 4) image.data[i] = 255;
	return PNG.sync.write(image);
}

export async function verifyBlank(
	root: string,
	release: Awaited<ReturnType<typeof verifyInitialResume>>
) {
	blank = true;
	try {
		const result = await publicUi('build', [
			...release.args,
			'--mode',
			'resume',
			'--out',
			join(root, 'blank')
		]);
		expect(result.steps.find((s: { status: string }) => s.status === 'failed')).toMatchObject({
			stepId: 'test-part-and-eye-review',
			errorCode: 'E_UI_EYE_FACTS'
		});
		expect(existsSync(join(root, 'fake-bin/eye.json'))).toBe(false);
		expect(git(root, 'rev-parse', ref)).toBe(release.initial);
		expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(release.initial);
	} finally {
		blank = false;
		process.exitCode = 0;
	}
}

export function verifyReview(
	root: string,
	release: Awaited<ReturnType<typeof verifyInitialResume>>
) {
	const capture = JSON.parse(readFileSync(join(root, 'fake-bin/eye.json'), 'utf8'));
	const facts = JSON.parse(
		capture.prompt.split('Facts:\n').at(-1).split('\n\nReturn only JSON')[0]
	);
	const shots = facts['tested screenshots'];
	const out = join(root, 'resumed');
	const files = readdirSync(out)
		.filter((name) => name.startsWith('part-'))
		.flatMap((dir) =>
			[1440, 768, 390].map((width) => hash(readFileSync(join(out, dir, width + '.png'))))
		);
	expect(files).toHaveLength(6);
	expect(capture.images.slice(2).sort()).toEqual(files.sort());
	expect(capture.images).toEqual([
		release.sheetSha256,
		release.responsiveSheetSha256,
		...shots.map((shot: { sha256: string }) => shot.sha256)
	]);
	expect(facts['visual fixture']).toEqual({
		visualFixtureSha256: release.fixturePin,
		designBindingSha256: release.pin
	});
	for (const [i, shot] of shots.entries()) {
		expect(shot).toMatchObject({
			part: i < 3 ? 'cart-summary' : 'PayButton',
			state: 'populated',
			png: '[attached image ' + (i + 3) + ']',
			width: [1440, 768, 390][i % 3],
			height: [900, 1024, 844][i % 3]
		});
		expect(shot).not.toHaveProperty('path');
	}
	expect(capture.prompt).not.toMatch(
		/FIXTURE_ONLY_SENTINEL|UNTRUSTED|PRIVATE_SOURCE|iVBORw0KGgo|visual-fixture.json/
	);
	expect(capture.prompt).not.toContain(root);
	for (const path of [
		'build.json',
		'component-registry.json',
		'src/PayButton.svelte',
		'src/Checkout.svelte'
	])
		expect(git(root, 'show', ref + ':' + path)).not.toMatch(
			/FIXTURE_ONLY_SENTINEL|visual-fixture|build-approvals|factoryRunUiVisualFixture/
		);
	expect(git(root, 'ls-tree', '-r', '--name-only', ref)).not.toContain('visual-fixture.json');
}
