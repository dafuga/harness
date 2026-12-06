import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const repoRoot = process.cwd();

function seedHubSettingsRun(root: string) {
	const src = join(repoRoot, 'test/commands/build-command/fixtures/hub-settings-page-ppd9fn');
	const canvasDir = join(
		root,
		'output/design-pages/HubSettingsPage/run-seed/designs/hub-settings-page-redraw'
	);
	mkdirSync(canvasDir, { recursive: true });
	for (const file of ['Desktop.html', 'Tablet.html', 'Phone.html']) {
		copyFileSync(join(src, file), join(canvasDir, file));
	}
	writeFileSync(
		join(canvasDir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'HubSettingsPage: drawn for review',
			artboards: [
				{ file: 'Desktop.html', title: 'Desktop' },
				{ file: 'Tablet.html', title: 'Tablet' },
				{ file: 'Phone.html', title: 'Phone' }
			]
		})
	);
}

function seededHubSettingsTracker() {
	const tracker = mockDesignTracker(['Review design: HubSettingsPage']);
	let attached = false;
	return async (args: string[], answers?: number[]) => {
		if (args[0] === 'artifact' && args[1] === 'seeded1') attached = true;
		if (args[0] === 'show' && args[1] === 'seeded1' && !attached) {
			return JSON.stringify({
				id: 'seeded1',
				title: 'Review design: HubSettingsPage',
				project: 'harness',
				attachments: [
					{
						kind: 'design',
						url:
							'https://github.com/dafuga/harness/tree/' +
							'a'.repeat(40) +
							'/designs/hub-settings-page-redraw'
					}
				]
			});
		}
		return tracker.call(args, answers);
	};
}

test(
	'shellOnly re-renders HubSettingsPage run-pPd9fN shell from shared components without altering approved content',
	() =>
		withTempDir('design-shell-only-hub-settings-', async (root) => {
			seedHubSettingsRun(root);
			const receipt = await drawPageDesign(
				root,
				'HubSettingsPage',
				{ shellOnly: true },
				{
					call: seededHubSettingsTracker(),
					publisher: mockDesignPublisher,
					model: async () => ({ costUsd: 0, data: { findings: [] } })
				}
			);
			expect(receipt.status).toBe('review');
			expect(receipt.costUsd).toBe(0);
			expect(receipt.checks[0]?.problems).toEqual([]);
			const desktop = readFileSync(join(root, receipt.artboards[0].path), 'utf8');
			expect(desktop).toContain('data-harness-component="sidebar"');
			expect(desktop).toContain('Harness Hub');
			expect(desktop).toContain('Appearance');
			expect(desktop).toContain('Reset to default');
			expect(desktop).toContain('Warm paper, dark text');
			expect(desktop).toContain('Deep navy, low glare');
			expect(desktop).toContain('Follows this device');
			expect(desktop).not.toContain('d="M14 6l8 8-8 8-8-8z"');
			const phone = readFileSync(join(root, receipt.artboards[2].path), 'utf8');
			expect(phone).toContain('data-harness-component="phone-tab-bar"');
			expect(phone).toContain('More');
		}),
	90_000
);

test(
	'self-check fails HubXfeedPage run-gmhAKT fixture for X hexagon logo and phone row list (rule 7)',
	() =>
		withTempDir('design-hub-xfeed-gmhAKT-', async (root) => {
			const { receipt, asked } = await pageFixtureDraw(root, {
				page: 'HubXfeedPage',
				subdir: 'hub-xfeed-page-gmhakt',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Phone' && /square tiles|grid|row/i.test(p.problem))
			).toBe(true);
			const phonePrompt = asked.find((a) => a.stage === 'phone')!.prompt.toLowerCase();
			expect(phonePrompt).toMatch(/every viewport|2 columns on phone|2-column/);
		}),
	90_000
);

function seedTwoLayoutRun(root: string) {
	seedHubSettingsRun(root);
	const canvasDir = join(
		root,
		'output/design-pages/HubSettingsPage/run-seed/designs/hub-settings-page-redraw'
	);
	rmSync(join(canvasDir, 'Tablet.html'));
	writeFileSync(
		join(canvasDir, 'canvas.json'),
		JSON.stringify({
			schemaVersion: 1,
			title: 'HubSettingsPage: two sizes',
			artboards: [
				{ file: 'Desktop.html', title: 'Desktop' },
				{ file: 'Phone.html', title: 'Phone' }
			]
		})
	);
	return canvasDir;
}

const shellOnlyOpts = () => ({
	call: seededHubSettingsTracker(),
	publisher: mockDesignPublisher,
	model: async () => ({ costUsd: 0, data: { findings: [] } })
});

test(
	'shellOnly handles 2-layout canvases idempotently without duplicating frames or token blocks',
	() =>
		withTempDir('design-shell-only-two-layout-', async (root) => {
			const canvasDir = seedTwoLayoutRun(root);
			const first = await drawPageDesign(
				root,
				'HubSettingsPage',
				{ shellOnly: true },
				shellOnlyOpts()
			);
			expect(first.status).toBe('review');
			expect(first.artboards).toHaveLength(2);
			writeFileSync(
				join(canvasDir, 'Desktop.html'),
				readFileSync(join(root, first.artboards[0].path), 'utf8')
			);
			const second = await drawPageDesign(
				root,
				'HubSettingsPage',
				{ shellOnly: true },
				shellOnlyOpts()
			);
			expect(second.status).toBe('review');
			const desktop = readFileSync(join(root, second.artboards[0].path), 'utf8');
			expect(desktop.match(/<div\b[^>]*\bhub-shell-frame\b/g)?.length).toBe(1);
			expect(desktop.match(/HARNESS_SHELL_TOKENS_START/g)?.length).toBe(1);
		}),
	90_000
);

test(
	'shellOnly records validation errors as blocked without throwing',
	() =>
		withTempDir('design-shell-only-invalid-', async (root) => {
			const canvasDir = seedTwoLayoutRun(root);
			const raw = readFileSync(join(canvasDir, 'Phone.html'), 'utf8');
			writeFileSync(
				join(canvasDir, 'Phone.html'),
				raw.replace('</main>', '<script>x=1</script></main>')
			);
			const invalid = await drawPageDesign(
				root,
				'HubSettingsPage',
				{ shellOnly: true },
				shellOnlyOpts()
			);
			expect(invalid.status).toBe('blocked');
			expect(invalid.reason).toMatch(/Phone:/);
		}),
	90_000
);

test(
	'self-check fails HubConnectDevicePage with H path logo inside Hub sidebar (run-izCKjT pattern)',
	() =>
		withTempDir('design-connect-device-izckjt-', async (root) => {
			const injectH = (_layout: string, html: string) =>
				html
					.replace('1440x960', '1440x900')
					.replace('height: 960px', 'height: 900px')
					.replace(
						'<i></i>',
						'<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect x="1" y="1" width="26" height="26" rx="7" fill="#f3c33b"/><path d="M8 8v12M20 8v12M8 14h12" stroke="#0d1a26" stroke-width="2.6" fill="none"/></svg>'
					);
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-reminders-page/approved',
				withReferences: false,
				mutate: injectH
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /logo/i.test(p.problem))).toBe(true);
		}),
	90_000
);
