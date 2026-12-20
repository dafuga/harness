import { drawHubFixture } from './support/factories/factoryRunFixture';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { digest, props, setup } from './support/uiVisualFixture';
import { syntheticPng } from './support/syntheticPng';

const { load, select } = vi.hoisted(() => ({ load: vi.fn(), select: vi.fn() }));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: load
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunUiPartHost', () => ({
	canRunWebReview: async () => true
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
			expect(shots[i]).toEqual({ width, height, path, sha256: digest(bytes) });
		}
	}));

test('verified prop-free target still gets all three actual fixture viewports', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load, '<section data-part="panel">Checkout</section>');
		select.mockReturnValue(Object.freeze({}));
		await f.run();
		expect(f.sizes).toEqual(sizes);
	}));

test('a second run without fixture renders the real empty state at the original pair', () =>
	withTempRepo(async (repo) => {
		const f = setup(repo, load);
		select.mockReturnValueOnce(props);
		await f.run();
		const empty = await f.run({});
		expect(empty.screenshots).toHaveLength(2);
		expect(f.sizes.slice(-2)).toEqual([
			[1440, 844],
			[390, 844]
		]);
		for (const html of f.html.slice(-2)) {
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
			expect(f.html).toHaveLength(1);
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

const offThemeStyles = [
	'color:#0d7a6f',
	'font-family:Arial',
	'font:12px serif',
	'border:1px solid teal',
	'color:rgb(0, 0, 0)',
	'background:var(--hx-color-text,#fff)',
	'font-size:17px',
	'--hx-color-primary:red',
	'background:var(--hx-color-fake)'
];

test('UIDesignFactory embeds Hub components in the shipped page and rejects theme drift', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'design-hub-'));
	vi.stubEnv('HARNESS_HUB_DESIGN_DIR', dir);
	try {
		const tokens = ['app-tokens', 'app-theme-light']
			.map((name) => readFileSync('packages/reports/src/lib/styles/' + name + '.css', 'utf8'))
			.join('\n');
		for (const [name, page, slot] of [
			['HubQuotaRing', 'home', 'account'],
			['TaskDraftCard', 'tasks', 'card']
		]) {
			const frame =
				'<div class="shell hub-shell"><header class="topbar">' +
				(slot === 'account' ? '<!-- COMPONENT -->' : '') +
				'<button id="account-btn">Account</button></header><nav class="sidebar">Tasks</nav><main>' +
				page +
				' sample ' +
				(slot === 'card' ? '<!-- COMPONENT -->' : '') +
				'</main><button id="chief-btn">Chief</button><button class="fb-trigger">Feedback</button><nav class="tabbar">More</nav></div>';
			writeFileSync(
				join(dir, page + '.json'),
				JSON.stringify({ revision: 'a'.repeat(40), tokens, frame, css: '.hub-shell{display:flex}' })
			);
			const result = await drawHubFixture(
				name,
				'<main><button style="color:var(--hx-color-primary);font-size:var(--hx-type-size-sm)">Review</button></main>'
			);
			expect.soft(result.check?.status).toBe('passed');
			expect(result.boards).toHaveLength(3);
			for (const board of result.boards) {
				expect.soft(board.includes(page + ' sample')).toBe(true);
				expect.soft(board.includes('class="fb-trigger"')).toBe(true);
				expect
					.soft(board.indexOf('>Review<') < board.indexOf('id="account-btn"'))
					.toBe(slot === 'account');
			}
			for (const prompt of result.prompts)
				expect.soft(prompt.includes('--hx-type-size-sm')).toBe(true);
		}
		for (const style of offThemeStyles) {
			const bad = await drawHubFixture('HubQuotaRing', '<main style="' + style + '">Review</main>');
			expect.soft(bad.check?.status, style).toBe('failed');
		}
	} finally {
		vi.unstubAllEnvs();
		rmSync(dir, { recursive: true, force: true });
	}
});
