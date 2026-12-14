import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { digest, props, setup } from './support/uiVisualFixture';
import { syntheticPng } from './support/syntheticPng';

const { load, select } = vi.hoisted(() => ({ load: vi.fn(), select: vi.fn() }));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: load
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', async (orig) => ({
	...(await orig<object>()),
	isUiPartTesterHost: () => true,
	localUiPartTesterHost: () => 'test-render-worker'
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture', () => ({
	uiVisualFixtureProps: select
}));
// The verifier is a sibling PR. Mock its unresolved local ID on the standalone tester branch.
vi.mock('./factoryRunUiVisualFixture', () => ({ uiVisualFixtureProps: select }));
afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});
const sizes = [
	[1440, 900],
	[768, 1024],
	[390, 844]
];
const refused = { code: 'PART_REVIEW_FAILED' };
test('mounts only the selected tester props, escapes Snippet text and binds three reviewer captures', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load);
		select.mockReturnValue(props);
		const result = await f.run();
		expect(f.html[0], 'expected populated Svelte branch').toContain('Synthetic invoice');
		expect(select).toHaveBeenCalledWith(
			expect.objectContaining({ ...f.request, visualFixture: f.fixture })
		);
		expect(select.mock.calls[0][0].visualFixture).toBe(f.fixture);
		expect(f.sizes).toEqual(sizes);
		for (const html of f.html) {
			expect(html).toContain('&lt;/span&gt;&lt;img');
			expect(html).not.toContain('<img');
			expect(html).not.toContain('No invoices');
		}
		expect(result).toMatchObject({
			ok: true,
			passed: true,
			part: 'panel',
			target: f.target,
			planSha256: f.request.planSha256,
			codeSha256: digest(f.code)
		});
		expect(JSON.stringify(result)).not.toContain('Synthetic invoice');
		const product = f.modules.get('/' + f.target);
		expect(product).toContain('No invoices');
		expect(product).not.toMatch(
			/Synthetic invoice|visual-fixture|build-approvals|uiVisualFixtureProps|createRawSnippet|snippetText/
		);
		expect(f.modules.get('/mount.js')).not.toMatch(
			/visual-fixture|build-approvals|factoryRunUiVisualFixture/
		);
		expect(f.modules.get('/')).not.toContain('Synthetic invoice');
		expect(readFileSync(join(f.root, f.target), 'utf8')).toBe(f.component);
		expect(repo.git('status', '--porcelain', '--', 'src')).toBe('');
		const shots = result.screenshots as {
			width: number;
			height: number;
			path: string;
			sha256: string;
		}[];
		expect(shots).toHaveLength(3);
		for (const [i, [width, height]] of sizes.entries()) {
			const path = shots[i].path;
			expect(path.startsWith(f.out + '/part-')).toBe(true);
			const bytes = readFileSync(path);
			expect(bytes).toEqual(syntheticPng(width, height));
			const fullPath = path.replace(/\.png$/, '-full.png');
			const fullBytes = readFileSync(fullPath);
			expect(fullBytes).toEqual(syntheticPng(width, height));
			expect(shots[i]).toEqual({
				width,
				height,
				path,
				sha256: digest(bytes),
				bytes: bytes.length,
				fullPagePath: fullPath,
				fullPageSha256: digest(fullBytes),
				fullPageWidth: width,
				fullPageHeight: height,
				target: f.target,
				targetId: 'panel',
				targetKind: 'component',
				viewport: ['desktop', 'tablet', 'phone'][i],
				state: 'default',
				capturedHost: 'test-render-worker',
				capturedAt: expect.stringMatching(/^\d{4}-/),
				buildId: expect.stringMatching(/^ui-build:/),
				projectId: expect.any(String),
				codeSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
				planSha256: 'b'.repeat(64)
			});
		}
	}));

test('verified prop-free target still gets all three actual fixture viewports', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load, '<section data-part="panel">Checkout</section>');
		select.mockReturnValue(Object.freeze({}));
		await f.run();
		expect(f.sizes).toEqual(sizes);
	}));

test('a second run without fixture renders the real empty state at every viewport', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load);
		select.mockReturnValueOnce(props);
		await f.run();
		const empty = await f.run({});
		expect(empty.screenshots).toHaveLength(3);
		expect(f.sizes.slice(-3)).toEqual(sizes);
		for (const html of f.html.slice(-3)) {
			expect(html).toContain('No invoices');
			expect(html).not.toContain('Synthetic invoice');
		}
		expect(f.modules.get('/mount.js')).not.toContain('Synthetic invoice');
	}));

test.each(['', '<button></button>'])(
	'refuses blank fixture render %s without injecting fallback markup',
	(body) =>
		withTempRepo(async (repo) => {
			const f = setup(repo, load, '<section data-part="panel">' + body + '</section>');
			select.mockReturnValue(Object.freeze({}));
			await expect(f.run()).rejects.toMatchObject(refused);
			expect(f.html).toHaveLength(3);
		})
);

test('refuses 844px substitute for the 900px desktop capture', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load, undefined, true);
		select.mockReturnValue(props);
		await expect(f.run()).rejects.toMatchObject(refused);
	}));

test.each([
	undefined,
	{ rows: { snippetText: 'wrong type' } },
	{ footer: { snippetText: 'unsafe', html: '<div/>' } },
	{ footer: { snippetText: '  ' } },
	{ footer: 'not a snippet' }
])('refuses unbound or malformed fixture %# before browser launch', (data) =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load);
		select.mockReturnValue(data);
		await expect(f.run()).rejects.toMatchObject(refused);
		expect(f.launch).not.toHaveBeenCalled();
	})
);
