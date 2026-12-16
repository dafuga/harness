import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pinUiPartTestRepo, configureTestProfile } from './support/uiPartTesterRepo';
import { syntheticPng } from './support/syntheticPng';
import { createTempDirectory } from './support/temporary';

async function invoke(request: Record<string, unknown>) {
	const sibling = '../src/commands/development-tooling/factory-command/factoryRunUiPartTester.ts';
	return (await import(sibling)).runUiPartTester(root, { planCommit, ...request }, out);
}

const { launch, host } = vi.hoisted(() => ({ launch: vi.fn(), host: vi.fn() }));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	homedir: () => join(root, 'profile'),
	hostname: host
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));

const target = 'packages/reports/src/Header.svelte';
const planSha256 = 'a'.repeat(64);
const section = { part: 'Header', componentName: 'Header', content: 'Show account actions' };
const header = { ...section, target, path: target, sharedDependencies: [], planSha256 };
const path = 'src/Footer.svelte';
const footer = { ...header, part: 'Footer', componentName: 'Footer', target: path, path };
const markup = '<footer data-part="Footer">Help</footer>';
const footerMarkup =
	`<script lang="ts">let {label='Help'}:{label:string}=$props();</script>` + markup;
const files = [
	{ path, content: footerMarkup },
	{ path: target, content: '<header data-part="Header">My account</header>' }
];
const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
function request(code = JSON.stringify({ files }, null, 2), prepared = [header, footer]) {
	return {
		part: header.part,
		target,
		planSha256,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digest(code) }
	};
}

let root: string, out: string, planCommit: string;
const seen = { part: 'Header', visible: true, meaningful: true, fits: true };
const [close, inspect, screenshot, navigate] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
const modules = new Map<string, string>();
const build = vi.fn();
const browser = { newContext: vi.fn(), close: vi.fn() };
const origin = 'https://candidate.invalid';
const route = vi.fn();
const locator = () => ({ evaluateAll: inspect });
const page = { on: vi.fn(), goto: navigate, locator, screenshot, setViewportSize: vi.fn() };

beforeEach(async () => {
	vi.clearAllMocks();
	root = await createTempDirectory('factory-ui-part-');
	planCommit = pinUiPartTestRepo(root);
	out = join(root, 'run');
	mkdirSync(out);
	modules.clear();
	host.mockReturnValue('harbor-mbp-2.local');
	vi.stubGlobal('Bun', { build });
	build.mockImplementation(async ({ entrypoints }: { entrypoints: string[] }) => ({
		success: true,
		outputs: entrypoints.map((path, i) => ({
			path: './lib' + i + '.js',
			text: async () => readFileSync(path, 'utf8')
		}))
	}));
	launch.mockResolvedValue(browser);
	browser.newContext.mockResolvedValue({ newPage: async () => page, route, close });
	navigate.mockImplementation(async (url: string) => {
		const handle = route.mock.calls[0][1];
		for (const resource of [url, origin + '/' + target, origin + '/mount.js']) {
			await handle({
				request: () => ({ url: () => resource }),
				fulfill: ({ body }: { body: string }) => modules.set(resource, body)
			});
		}
	});
	inspect.mockResolvedValue([seen]);
	screenshot.mockImplementation(() =>
		syntheticPng(
			page.setViewportSize.mock.lastCall![0].width,
			page.setViewportSize.mock.lastCall![0].height
		)
	);
});
afterEach(() => {
	vi.unstubAllGlobals();
	rmSync(root, { recursive: true, force: true });
});

const failure = { code: 'PART_REVIEW_FAILED' };

test('refuses the old unconditional pass without generated code', async () => {
	await expect(invoke({ part: 'Header', target })).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test('binds fresh render proof to compiled target bytes and judge row', async () => {
	host.mockReturnValue('Daniels-MacBook-Pro.local');
	configureTestProfile(root);
	const input = request();
	const result = await invoke(input);
	expect(result).toMatchObject({
		ok: true,
		passed: true,
		part: 'Header',
		target,
		planSha256,
		codeSha256: digest(input['ui-part-code']),
		rowSha256: digest(JSON.stringify(input['judge-rows'][0]))
	});
	expect(modules.get(origin + '/' + target)).toContain('My account');
	expect(modules.get(origin + '/' + target)).not.toContain('Help');
	expect(modules.get(origin + '/mount.js')).toContain(target);
	expect(browser.newContext).toHaveBeenCalledWith(
		expect.objectContaining({ offline: true, serviceWorkers: 'block' })
	);
	const abort = vi.fn();
	const url = () => 'https://external.invalid/';
	await route.mock.calls[0][1]({ request: () => ({ url }), abort });
	expect(abort).toHaveBeenCalledOnce();
	expect(result.screenshots.map((shot: { width: number }) => shot.width)).toEqual([1440, 768, 390]);
	for (const shot of result.screenshots) {
		const folder = basename(dirname(shot.path));
		expect(folder).toMatch(/^part-[a-zA-Z0-9]{6}$/);
		const index = JSON.parse(readFileSync(join(out, folder, 'Header.json'), 'utf8'));
		expect(index).toMatchObject({
			target,
			part: 'Header',
			codeSha256: result.codeSha256,
			screenshots: result.screenshots
		});
		const png = syntheticPng(shot.width, shot.height);
		expect(shot.sha256).toBe(digest(png));
		expect(readFileSync(shot.path)).toEqual(png);
	}
	expect(close).toHaveBeenCalledOnce();
	expect(browser.close).toHaveBeenCalledOnce();
});

test('allows several planned parts in a single prepared file', async () => {
	const both = { path: target, content: files.map((file) => file.content).join('') };
	inspect.mockResolvedValue([seen, { ...seen, part: 'Footer' }]);
	const input = request(JSON.stringify({ files: [both] }), [header, { ...header, part: 'Footer' }]);
	await expect(invoke(input)).resolves.toMatchObject({ passed: true });
});

const valid = request();
const receipt = valid['module-test-result'];
const candidate = (...entries: typeof files) => request(JSON.stringify({ files: entries }));
test.each([
	{ planCommit: undefined },
	candidate({ path, content: markup }, files[1]),
	{ target: footer.path },
	{ planSha256: 'b'.repeat(64) },
	{ 'judge-rows': [] },
	{ 'judge-rows': valid['judge-rows'].slice(1) },
	{ 'judge-rows': valid['judge-rows'].map((r) => ({ ...r, content: 'Altered' })) },
	{ 'judge-rows': valid['judge-rows'].map((r) => ({ ...r, status: 'passed' })) },
	{ 'prepared-targets': [header, header] },
	{ 'prepared-targets': [] },
	{ 'module-test-result': { ...receipt, passed: false } },
	{ 'module-test-result': { ...receipt, status: 'failed' } },
	{ 'module-test-result': { ...receipt, refused: true } },
	{ 'module-test-result': { ...receipt, planSha256: 'b'.repeat(64) } },
	{ 'module-test-result': { ...receipt, parts: ['Footer'] } },
	{ 'module-test-result': { ...receipt, paths: [target] } },
	{ 'module-test-result': { ...receipt, codeSha256: 'b'.repeat(64) } },
	{ 'ui-part-code': JSON.stringify({ files }) },
	request('not JSON'),
	candidate(files[0]),
	candidate(...files, files[1]),
	candidate(...files, { path: 'src/Extra.svelte', content: 'extra' }),
	candidate(files[0], { path: target, content: '<section>' }),
	candidate(files[0], { path: target, content: '<p>no marker</p>' }),
	...['../Header.svelte', 'src/../Header.svelte', '/src/Header.svelte', 'src/Header.ts'].map(
		(path) => ({
			...request(JSON.stringify({ files: [{ ...files[1], path }] }), [
				{ ...header, path, target: path }
			]),
			target: path
		})
	)
])('rejects missing or inconsistent host input before launch %#', async (patch) => {
	await expect(invoke({ ...valid, ...patch })).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test('refuses symlinked target ancestors and execution on the primary Mac', async () => {
	host.mockReturnValue('daniel-primary-mbp');
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	host.mockReturnValue('harbor-mbp-2');
	symlinkSync(out, join(root, 'packages'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(launch).not.toHaveBeenCalled();
});

test.each([
	[],
	[seen, seen],
	[{ ...seen, part: 'Footer' }],
	[{ ...seen, visible: false }],
	[{ ...seen, meaningful: false }],
	[{ ...seen, fits: false }]
])('requires all viewports to pass %#', async (...bad) => {
	inspect.mockResolvedValueOnce([seen]).mockResolvedValueOnce(bad);
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(close).toHaveBeenCalledOnce();
	expect(browser.close).toHaveBeenCalledOnce();
});

test('rejects absent PNGs, failed browser tests and compile errors despite prior success', async () => {
	writeFileSync(join(out, 'previous.png'), syntheticPng(1440, 844));
	screenshot.mockResolvedValueOnce(Buffer.from('not PNG'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	navigate.mockRejectedValueOnce(new Error('browser failure'));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	screenshot.mockResolvedValueOnce(syntheticPng(390, 844));
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	build.mockResolvedValueOnce({ success: false, outputs: [] });
	await expect(invoke(valid)).rejects.toMatchObject(failure);
	expect(browser.close).toHaveBeenCalledTimes(3);
});

test('renders each planned state independently and rejects a stale marker before capture', async () => {
	const states = ['empty', 'pending approval'];
	const row = { ...header, states };
	const input = request(JSON.stringify({ files }), [row, footer]);
	const entries: string[] = [];
	inspect.mockImplementation(async () => {
		const entry = modules.get(origin + '/mount.js')!;
		entries.push(entry);
		const state = states.find((name) => entry.includes(name));
		return [{ ...seen, state }];
	});
	const result = await invoke(input);
	expect(result.states.map((r: { state: string }) => r.state)).toEqual(states);
	const paths = new Set<string>();
	for (const [i, r] of result.states.entries()) {
		expect(r.screenshots.map((s: { width: number }) => s.width)).toEqual([1440, 768, 390]);
		for (const shot of r.screenshots) {
			paths.add(shot.path);
			const index = JSON.parse(readFileSync(join(dirname(shot.path), 'Header.json'), 'utf8'));
			expect(index).toMatchObject({
				state: states[i],
				codeSha256: result.codeSha256,
				screenshots: r.screenshots
			});
		}
	}
	expect(paths.size).toBe(6);
	expect(entries).toHaveLength(6);
	inspect.mockResolvedValue([{ ...seen, state: 'empty' }]);
	await expect(invoke(input)).rejects.toMatchObject(failure);
	expect(screenshot).toHaveBeenCalledTimes(9);
});
