import { expect, test } from 'vitest';
import {
	composeSharedShellArtboard,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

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

test(
	'self-check fails .vault-brand V-path SVG and .sidebar-brand::before pseudo-element glyph',
	() =>
		withTempDir('design-brand-pseudo-override-', async (root) => {
			const shell = await loadSharedShell(process.cwd());
			const desktopCss = `<style>[data-harness-component='sidebar'] .sidebar-brand::before{content:"V"}</style><main><h1>Vault</h1></main>`;
			expect(
				composeSharedShellArtboard(
					shell,
					'VaultSettingsPage',
					{ layout: 'desktop', size: { width: 1440, height: 900 } },
					desktopCss
				).html
			).toContain('.sidebar-brand::before');

			const injectVaultHeader = (layout: string, html: string) => {
				if (layout === 'desktop') {
					return html.replace(
						'</style>',
						'aside .brand::before{content:"V";display:inline-block}</style>'
					);
				}
				if (layout === 'phone') {
					return html.replace(
						'<header',
						'<header><div class="vault-brand"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l5 10 5-10"/></svg>Harness Hub</div></header><header'
					);
				}
				return html;
			};
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'hub-reminders-page/approved',
				withReferences: false,
				mutate: (l, h) =>
					injectVaultHeader(
						l,
						h.replace('1440x960', '1440x900').replace('height: 960px', 'height: 900px')
					)
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
		}),
	90_000
);
