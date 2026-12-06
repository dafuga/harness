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
			expect(desktop).toMatch(/number[\s-]match/);
			expect(desktop).toMatch(/pairing code/);
			expect(desktop).toMatch(/location/);
			expect(desktop).toMatch(/neutral sample/);
			const review = asked.find((a) => a.stage === 'review')!.prompt.toLowerCase();
			expect(review).toMatch(/harness hub|shared.*shell/);
			expect(review).toMatch(/light.*dark|theme/);
			expect(review).toMatch(/locked/);
			expect(review).toMatch(/type.*pairing code|scan.*qr/);
			expect(review).not.toMatch(/pairing codes or location metadata/);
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
	'self-check fails rejected HubConnectDevicePage custom top-nav without flagging check-only code or location',
	() =>
		withTempDir('design-connect-device-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-connect-device',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => /harness hub|shell|sidebar/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => /pairing code|qr/i.test(p.problem))).toBe(false);
			expect(problems.some((p) => /location/i.test(p.problem))).toBe(false);
		}),
	90_000
);

function hubDeviceApprovalBoard(layout: 'desktop' | 'tablet' | 'phone', bodyContent: string) {
	const sizes = { desktop: '1440x900', tablet: '834x1194', phone: '390x844' };
	const [w, h] = sizes[layout].split('x');
	const sidebar =
		layout === 'phone'
			? ''
			: `<aside class="sidebar"><div class="brand"><svg class="sidebar-logo" viewBox="0 0 14 14" aria-hidden="true"><rect width="14" height="14" rx="4"/></svg>Harness Hub</div><nav><a href="#">Home</a><a href="#">Tasks</a><a href="#">Reminders</a><a href="#" aria-current="page">Agents</a><a href="#">Projects</a><a href="#">Scheduled</a><a href="#">Plans</a><a href="#">Settings</a></nav></aside>`;
	const tabbar =
		layout === 'phone'
			? `<nav class="tabbar"><a href="#">Home</a><a href="#">Tasks</a><a href="#">Reminders</a><a href="#" aria-current="page">Agents</a><a href="#">More</a></nav>`
			: '';
	return `<!doctype html><html><head><meta charset="utf-8"><meta name="artboard-size" content="${sizes[layout]}"><style>
:root{color-scheme:light;--bg:#f2efe3;--sf:#f2f5fa;--tx:#0d1a26;--bd:#d2d6dc;--pri:#755200}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0d1a26;--sf:#101f2d;--tx:#f2f5fa;--bd:#1f3144;--pri:#f3c33b}
*{box-sizing:border-box;margin:0}body{width:${w}px;height:${h}px;background:var(--bg);color:var(--tx);font:14px/1.4 system-ui;display:flex;flex-direction:${layout === 'phone' ? 'column' : 'row'}}
.sidebar{width:220px;height:${h}px;background:var(--sf);border-right:1px solid var(--bd);padding:16px;display:flex;flex-direction:column;gap:8px;flex:none}
.sidebar a{display:block;padding:8px;color:var(--tx);text-decoration:none}
main{flex:1;padding:24px;display:flex;flex-direction:column;gap:16px}
.nums{display:flex;gap:12px}.num-btn{min-width:56px;min-height:48px;border:1px solid var(--bd);border-radius:10px;background:var(--sf);color:var(--tx);font-size:18px;font-weight:700}
.field{display:block;min-height:44px;padding:8px 12px;border:1px solid var(--bd);border-radius:8px;background:var(--sf);color:var(--tx)}
.tabbar{display:flex;margin-top:auto;background:var(--sf);border-top:1px solid var(--bd);height:64px;align-items:center}
.tabbar a{flex:1;text-align:center;color:var(--tx);text-decoration:none;font-size:12px}
</style></head><body>${sidebar}<main><h1>Approve device sign-in</h1>${bodyContent}</main>${tabbar}</body></html>`;
}

test(
	'self-check passes number-match approval sheet with rough sign-in location',
	() =>
		withTempDir('design-number-match-pass-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-connect-device',
				withReferences: false,
				mutate: (layout) =>
					hubDeviceApprovalBoard(
						layout,
						`<section class="panel"><p>New device signed in with your Google account — tap the matching number on your phone, then approve with Face ID. Never type a code someone sent you.</p><p>Studio Mac · Requested just now · Near San Francisco</p><div class="nums"><button class="num-btn" type="button">18</button><button class="num-btn" type="button">42</button><button class="num-btn" type="button">73</button></div></section>`
					)
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test(
	'self-check fails type-the-code pairing form and scan-QR pairing flow',
	() =>
		withTempDir('design-type-code-fail-', async (root) => {
			const cases: [string, RegExp][] = [
				[
					`<section class="panel"><label for="code">Pairing code</label><input id="code" class="field" type="text" placeholder="Enter 6-digit code" /><button type="button">Pair device</button></section>`,
					/type|enter.*code|pairing code/i
				],
				[
					`<section class="panel"><label for="device-code">Code shown on your Harness device</label><input id="device-code" class="field" type="text" placeholder="ABCD-EFGH" autocomplete="off" /><button type="button">Approve this device</button></section>`,
					/type-the-code|pairing/i
				],
				[
					`<section class="panel"><p>Enter this code on your iPhone or Mac: 482 913. Open Harness on a device you already use; it will ask you to type this code.</p></section>`,
					/type-the-code|pairing/i
				],
				[
					`<section class="panel"><p>Scan this QR code with your phone camera to pair your device.</p></section>`,
					/qr/i
				],
				[
					`<section class="panel"><button type="button">Scan another QR code</button></section>`,
					/qr/i
				]
			];
			for (const [panelHtml, match] of cases) {
				const res = await pageFixtureDraw(root, {
					page: 'HubConnectDevicePage',
					subdir: 'hub-connect-device',
					withReferences: false,
					mutate: (layout) => hubDeviceApprovalBoard(layout, panelHtml)
				});
				expect(res.receipt.status).toBe('blocked');
				expect(res.receipt.checks[0]?.problems.some((p) => match.test(p.problem))).toBe(true);
			}
		}),
	90_000
);
