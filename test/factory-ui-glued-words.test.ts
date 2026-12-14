import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';

let browser: Browser;
beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('glued words check catches 3linked and Studio Maclinked while allowing spaced/separated text and normal units', async () => {
	const ctx = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
	const page = await ctx.newPage();
	try {
		// Bad case 1: "3linked" in single text node
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="HubHomePage"><h1>Home</h1><p class="status">3linked workspaces</p></main>
		</body></html>`);
		const snap1 = await collectRenderedDomSnapshot(page, 'HubHomePage', false);
		const issues1 = auditRenderedDomIssues(snap1, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues1.some((i) => i.includes('Glued words') && i.includes('3linked'))).toBe(true);

		// Bad case 2: adjacent spans "Studio Mac" + "linked" with zero space/gap
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="HubHomePage"><h1>Home</h1><p class="status"><span>Studio Mac</span><span>linked</span></p></main>
		</body></html>`);
		const snap2 = await collectRenderedDomSnapshot(page, 'HubHomePage', false);
		const issues2 = auditRenderedDomIssues(snap2, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues2.some((i) => i.includes('Glued words') && i.includes('Studio Maclinked'))).toBe(true);

		// Bad case 3: middle-dot separator missing space before or after ("Active· Primary Mac" / "Active ·Primary Mac")
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="HubAgentsPage"><h1>Agents</h1><p class="meta">Active· Primary Mac</p></main>
		</body></html>`);
		const snapDot1 = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const issuesDot1 = auditRenderedDomIssues(snapDot1, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issuesDot1.some((i) => i.includes('Glued words') && i.includes('Active·'))).toBe(true);

		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="HubAgentsPage"><h1>Agents</h1><p class="meta">Active ·Primary Mac</p></main>
		</body></html>`);
		const snapDot2 = await collectRenderedDomSnapshot(page, 'HubAgentsPage', false);
		const issuesDot2 = auditRenderedDomIssues(snapDot2, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issuesDot2.some((i) => i.includes('Glued words') && i.includes('·Primary'))).toBe(true);

		// Good case: proper separator " · ", normal spaces, units, 7-40 char hex commit IDs, <code> text, and vertically stacked blocks
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="HubHomePage">
				<h1>Home</h1>
				<p class="status"><span>Studio Mac</span> · <span>3 linked</span> · <span>1st run in 5mins (44px)</span></p>
				<p class="commit">Commit 9abcdef and 3cafebe1234567890</p>
				<p><code>3linked</code></p>
				<div class="stack"><div>All</div><div>Tracker</div></div>
			</main>
		</body></html>`);
		const snap3 = await collectRenderedDomSnapshot(page, 'HubHomePage', false);
		const issues3 = auditRenderedDomIssues(snap3, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues3.some((i) => i.includes('Glued words'))).toBe(false);
	} finally {
		await ctx.close();
	}
});
