import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw, remindersFixtureDraw } from './designPageDrawFixture';

test(
	'drawer and review prompts enforce shared Hub shell, theme polarity, tile grids, and product rules',
	() =>
		withTempDir('design-product-prompts-', async (root) => {
			const { receipt, asked } = await remindersFixtureDraw(root, 'approved');
			expect(receipt.status).toBe('review');
			const desktop = asked.find((a) => a.stage === 'desktop')!.prompt.toLowerCase();
			expect(desktop).toMatch(/harness hub/);
			expect(desktop).toMatch(/:root.*data-theme="dark"|light.*dark/);
			expect(desktop).toMatch(/square tiles|tile grid/);
			expect(desktop).toMatch(/pairing code/);
			expect(desktop).toMatch(/location/);
			expect(desktop).toMatch(/neutral sample/);
			const review = asked.find((a) => a.stage === 'review')!.prompt.toLowerCase();
			expect(review).toMatch(/harness hub|shared.*shell/);
			expect(review).toMatch(/light.*dark|theme/);
			expect(review).toMatch(/locked/);
			expect(review).toMatch(/pairing code/);
		}),
	90_000
);

test(
	'self-check fails rejected VaultEntriesPage renders (separate app shell, row list, locked contradiction, search drift, personal handles)',
	() =>
		withTempDir('design-vault-entries-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultEntriesPage',
				subdir: 'hub-vault-entries',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => /harness hub|shell|sidebar|tab bar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /square tiles|grid|row/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /locked/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /search/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /neutral sample|personal/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails rejected HubXfeedPage renders (light rendered dark, shell drift, omitted status)',
	() =>
		withTempDir('design-hub-xfeed-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubXfeedPage',
				subdir: 'hub-xfeed',
				withReferences: false,
				mutate: (layout, html) => {
					if (layout === 'desktop') {
						return html
							.replace('--hx-color-background: #f2efe3;', '--hx-color-background: #0d1a26;')
							.replace('--hx-color-surface: #f2f5fa;', '--hx-color-surface: #101f2d;')
							.replace('--hx-color-surface-card: #fafcfe;', '--hx-color-surface-card: #14273a;');
					}
					if (layout === 'phone') {
						const start = html.indexOf('<div class="status"');
						const end = html.indexOf('</main>', start);
						return start !== -1 && end !== -1 ? html.slice(0, start) + html.slice(end) : html;
					}
					return html;
				}
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(
				problems.some((p) => p.artboard === 'Desktop' && /light.*dark|theme/i.test(p.problem))
			).toBe(true);
			expect(problems.some((p) => /harness hub|shell|sidebar|tab bar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /status/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails rejected HubConnectDevicePage renders (pairing code, location, custom top-nav)',
	() =>
		withTempDir('design-connect-device-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-connect-device',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => /pairing code/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /location/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /harness hub|shell|sidebar/i.test(p.problem))).toBe(true);
		}),
	90_000
);
