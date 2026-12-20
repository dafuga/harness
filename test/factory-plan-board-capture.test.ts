import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { executeLoadAndCapture } from '../output/built-factories/UIPlanFactory/steps/load-and-capture/load-and-capture';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempDir } from './support/temporary';
import type { Row } from './factory-plan-board-capture.types';

// The last row is a viewport-fixed marker. Rescaling a full-page screenshot
// or cropping an 844px viewport cannot put it at the right coordinates.
const html = `<!doctype html><style>
body { margin: 0; height: 1183px; background: #e00 }
@media (width: 320px) and (height: 240px) { body { background: #00c } }
footer { position:fixed; right:0; bottom:0; width:1px; height:1px; background:#0f0 }
</style><footer></footer>`;

function capture(manifest: Row, launch: (action: string, request: Row) => Promise<Row>) {
	return executeLoadAndCapture(
		{ manifestPath: 'offline.json' },
		{
			'filesystem.read-design-manifest': async () => ({
				content: { decision: 'approved', ...manifest }
			}),
			'playwright.launch': launch
		}
	);
}
function decode(reply: Row) {
	return PNG.sync.read(Buffer.from(String(reply.png), 'base64'));
}

test('UIPlan renders the approved viewport at device scale one, even with vertical overflow', async () => {
	await withTempDir('plan-artboard-', async (root) => {
		const host = hostOutsideAdapter(root, root);
		const result = await capture(
			{ artboards: [{ id: 'a', width: 320, height: 240, html }] },
			(action, req) => host('playwright.launch', action, req)
		);
		const [board] = result['artboard captures'] as Row[];
		const image = decode(board);
		expect([image.width, image.height], 'expected exact declared artboard dimensions').toEqual([
			320, 240
		]);
		expect([...image.data.subarray(0, 4)]).toEqual([0, 0, 204, 255]);
		expect([...image.data.subarray(-8)]).toEqual([0, 0, 204, 255, 0, 255, 0, 255]);
	});
}, 15000);

test('width-only legacy sheets still include the full document', async () => {
	await withTempDir('plan-full-', async (root) => {
		const host = hostOutsideAdapter(root, root);
		const image = decode(await host('render', 'capture', { html, width: 320, height: 240 }));
		expect([image.width, image.height]).toEqual([320, 1183]);
		expect([...image.data.subarray(0, 4)]).toEqual([238, 0, 0, 255]);
	});
}, 15000);

test('only artboard captures opt in, including aliases and single-board manifests', async () => {
	const launch = vi.fn(async (_action: string, _request: Row) => ({
		format: 'png',
		png: 'fixture'
	}));
	await capture(
		{
			artboards: [{ html, viewportWidth: 768, viewportHeight: 1024 }],
			libraryPictures: [{ html, width: 270, height: 340 }]
		},
		launch
	);
	await capture({ html, width: 1440, height: 900 }, launch);
	expect(launch.mock.calls.map(([, req]) => req)).toEqual([
		{ html, width: 768, height: 1024, artboard: true },
		{ html, width: 270 },
		{ html, width: 1440, height: 900, artboard: true }
	]);
});
test.each([
	{ width: 320 },
	{ height: 240 },
	{ width: 0, height: 240 },
	{ width: 320, height: -2 },
	{ width: 1.5, height: 240 },
	{ width: 320, height: Infinity },
	{ width: 'broken', height: 'bad' }
])('refuses invalid declared dimensions %o before rendering', async (size) => {
	const launch = vi.fn(async () => ({ png: 'fixture' }));
	await expect(capture({ artboards: [{ html, ...size }] }, launch)).rejects.toMatchObject({
		code: 'INVALID_INPUT'
	});
	expect(launch).not.toHaveBeenCalled();
});
test('never starts capture for an unapproved design', async () => {
	const launch = vi.fn(async () => ({ png: 'fixture' }));
	await expect(
		capture({ decision: 'rejected', artboards: [{ html, width: 320, height: 240 }] }, launch)
	).rejects.toMatchObject({ code: 'DESIGN_NOT_APPROVED' });
	expect(launch).not.toHaveBeenCalled();
});

test.each([
	{ width: 1440 },
	{ width: '1440', height: 900 },
	{ width: 320, height: 100.5 },
	{ width: 4097, height: 900 },
	{ width: 320, height: 8193 }
])(
	'render adapter rejects an unsupported artboard %o instead of silently taking a sheet',
	async (size) => {
		await withTempDir('plan-bad-size-', async (root) => {
			const host = hostOutsideAdapter(root, root);
			await expect(
				host('playwright.launch', 'launch', { html, artboard: true, ...size })
			).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
		});
	}
);

const review = { id: 'publish-and-post-review', inputs: ['shared component marks'] };
const shared = 'plan-shared output: shared components';

test('the generated plan review receives the settled component marks after the table check', async () => {
	const { mergeStepOutputs, factoryStepInput } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	const { executePublishAndPostReview } =
		await import('../output/built-factories/UIPlanFactory/steps/publish-and-post-review/publish-and-post-review');
	const marks = [{ name: 'ListRow', sections: ['Home'], library: 'ListRow' }];
	const bag = { 'plan.txt': 'Build Plan: HomePage', 'plan.md': '# HomePage' };
	mergeStepOutputs(bag, { [shared]: marks });
	mergeStepOutputs(bag, { 'check.json': { status: 'passed' }, 'run.json': { name: 'HomePage' } });
	const input = factoryStepInput(bag, review, []);
	const commit = vi.fn(async () => ({ ok: true, commit: 'a'.repeat(40) }));
	const ok = async () => ({ ok: true });
	const result = await executePublishAndPostReview(input, {
		'git.commit': commit,
		'git.push-registry': ok,
		'git.push-build-plans': ok,
		'tracker.flag-review': ok
	});
	expect(input['shared component marks']).toEqual(marks);
	expect(result['local commit']).toBe('a'.repeat(40));
	expect(commit).toHaveBeenCalledOnce();
});

test('only a component list can supply missing marks, never an extra path or ref', async () => {
	const { factoryStepInput } =
		await import('../src/commands/development-tooling/factory-command/factoryRunRunner');
	for (const value of [[], ['src/other.ts'], { ref: 'other' }, [null], [[]]]) {
		expect(
			factoryStepInput({ [shared]: value }, review, [])['shared component marks']
		).toBeUndefined();
	}
	const explicit = [{ name: 'existing' }];
	const input = { [shared]: [{ name: 'ListRow' }], 'shared component marks': explicit };
	expect(factoryStepInput(input, review, [])['shared component marks']).toBe(explicit);
});

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { realpathSync } from 'node:fs';

test('plan commit resolves all four filenames under the actual run directory', async () => {
	await withTempDir('plan-output-', async (temp) => {
		const root = realpathSync(temp);
		const git = (...args: string[]) =>
			execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
		git('init', '-q');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		git('commit', '--allow-empty', '-qm', 'root');
		const host = hostOutsideAdapter(root, join(root, 'out'));
		const paths = ['plan.txt', 'plan.md', 'check.json', 'run.json'];
		const prefix = 'output/build-plans/NumberTile/run-1/';
		for (const name of paths)
			await host('filesystem.write-plan', 'write-plan', { path: prefix + name, content: 'data' });
		await expect(
			host('git.commit', 'commit', { paths: ['other.txt'], message: 'reject' })
		).rejects.toThrow();
		await host('git.commit', 'commit', { paths, message: 'Publish plan: NumberTile' });
		expect(git('ls-tree', '-r', '--name-only', 'HEAD').split('\n')).toEqual(
			paths.map((p) => 'out/files/' + prefix + p).sort()
		);
	});
});
test('UIPlan inventories rendered sign-in controls across sizes without hidden viewer inputs', async () => {
	await withTempDir('plan-sign-in-', async (root) => {
		const host = hostOutsideAdapter(root, root);
		const markup = `<style>@media(max-width:400px){.wide{display:none}}</style>
			<button class="signin">Sign in with Google</button>
			<input type="file" id="pvfile" multiple hidden="">
			<div style="display:none"><button id="viewer">Upload</button></div>
			<input id="device" class="wide"><button disabled id="pending">Waiting</button>`;
		const result = await capture(
			{
				artboards: [390, 768].map((width) => ({
					id: String(width),
					width,
					height: 844,
					html: markup
				}))
			},
			(action, req) => host('playwright.launch', action, req)
		);
		const rows = result['DOM element inventory'] as Row[];
		expect(
			rows.filter((row) => ['input', 'button'].includes(String(row.tag))).map((row) => row.selector)
		).toEqual(['button.signin', 'button#pending', 'input#device.wide']);
	});
}, 30000);

test('UIPlan inventories a sign-in button after the card entrance animation', async () => {
	await withTempDir('plan-card-', async (root) => {
		const host = hostOutsideAdapter(root, root);
		const html = `<style>@keyframes up{from{opacity:0}}.card{animation: up 5s ease-out}</style>
			<div class="card"><button class="signin">Sign in with Google</button></div>`;
		const result = await capture(
			{ artboards: [{ id: 'phone', width: 390, height: 844, html }] },
			(action, req) => host('playwright.launch', action, req)
		);
		expect(result['DOM element inventory']).toContainEqual(
			expect.objectContaining({ selector: 'button.signin' })
		);
	});
}, 15000);
