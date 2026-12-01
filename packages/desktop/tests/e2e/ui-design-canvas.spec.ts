import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { projectFixture } from './ui-project-fixture';
import { withTempDir } from '../../../../test/support/temporary';
import { localDesignCanvases } from '../../src/lib/development-tooling/desktop-bridge/localDesignCanvases';

async function localCanvas() {
	return withTempDir('mac-canvas-e2e-', async (root) => {
		const git = (...args: string[]) =>
			execFileSync(
				'git',
				['-c', 'user.name=Testing', '-c', 'user.email=test@example.test', ...args],
				{ cwd: root }
			);
		git('init', '-q', '-b', 'feat/cards');
		git('commit', '-q', '--allow-empty', '-m', 'Fixture');
		const sample = resolve(import.meta.dirname, '../../../../designs/needs-you');
		cpSync(sample, join(root, 'designs/needs-you'), { recursive: true });
		mkdirSync(join(root, 'designs/broken'));
		writeFileSync(join(root, 'designs/broken/canvas.json'), '{');
		return localDesignCanvases(root, null).catch((error: Error) => error.message);
	});
}

/** With HARNESS_VERIFY=1 the built renderer is served under the packaged app's own policy. */
test('the Mac app shows a local canvas under its own strict policy', async ({ page }, info) => {
	test.setTimeout(90_000);
	const answer = await localCanvas();
	await page.addInitScript((data) => {
		Object.assign(window, {
			harness: {
				designCanvases: async () => {
					if (typeof data === 'string') throw new Error(data);
					return data;
				},
				onRunEvent: () => () => {}
			}
		});
	}, answer);
	await page.emulateMedia({ colorScheme: 'dark' });
	const opened = await page.goto('/designs?projectId=p1&from=%2Fharness%2Fpages');
	if (process.env.HARNESS_VERIFY === '1')
		expect(opened?.headers()['content-security-policy']).toContain("frame-src 'none'");
	const folder = process.env.DESIGN_PROOF_DIR ?? info.outputDir;
	mkdirSync(folder, { recursive: true });
	const frame = page.frameLocator('iframe[title="Home on desktop"]');
	const heading = frame.getByRole('heading', { name: /Needs you/ });
	const failure = page.getByText('canvas.json is not JSON', { exact: true });
	await expect
		.poll(async () => (await heading.isVisible()) || (await failure.isVisible()), {
			timeout: 45_000
		})
		.toBe(true);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
	await page.screenshot({ path: join(folder, 'mac-canvas-dark.png') });
	await expect(heading).toBeVisible();
	if (typeof answer === 'string' || !answer.canvas) throw new Error('Expected the readable canvas');
	const canvas = answer.canvas;
	await expect(page.locator('.design-board')).toHaveCount(canvas.boards.length);
	await expect(page.locator('iframe').first()).toHaveAttribute('sandbox', '');
	await expect(
		page.getByText(`feat/cards · ${answer.commit.slice(0, 7)} and local edits`)
	).toBeVisible();
	await expect(page.getByRole('link', { name: '← Project' })).toHaveAttribute(
		'href',
		'/harness/pages'
	);
	await expect(
		page.getByRole('button', { name: /broken \(unreadable canvas.json\)/ })
	).toBeVisible();
	const selected = page.getByRole('navigation', { name: 'Canvases' }).getByRole('button', {
		name: `${canvas.title} ${canvas.boards.length}`,
		exact: true
	});
	await expect(selected).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 });
	await page.getByRole('button', { name: /^Other modal on iPhone, / }).dblclick();
	const full = page.getByRole('dialog', { name: 'Other modal on iPhone' });
	await expect(full.frameLocator('iframe').getByRole('dialog')).toBeVisible();
	await page.screenshot({ path: join(folder, 'mac-artboard-full.png') });
});

test('a local project offers Designs only when its bridge reads canvases', async ({ page }) => {
	await projectFixture(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Open Alpha', exact: true }).click();
	const categories = page.getByRole('navigation', { name: 'Catalog categories' });
	await expect(categories.getByRole('link', { name: 'Pages' })).toBeVisible();
	await expect(categories.getByRole('link', { name: 'Designs' })).toHaveCount(0);
	await page.addInitScript(() => {
		const host = window as unknown as { harness: Record<string, unknown> };
		host.harness.designCanvases = async () => ({
			commit: 'c'.repeat(40),
			branch: 'main',
			branches: ['main'],
			canvases: [],
			canvas: null
		});
	});
	await page.reload();
	await categories.getByRole('link', { name: 'Designs' }).click();
	await expect(page.getByText('No canvas in this checkout.', { exact: false })).toBeVisible();
	await page.getByRole('link', { name: '← Project' }).click();
	await expect(categories.getByRole('link', { name: 'Pages' })).toBeVisible();
});
