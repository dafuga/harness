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

test('catches empty table columns, empty table cells, and duplicate status words while accepting populated tables', async () => {
	const ctx = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
	const page = await ctx.newPage();
	try {
		// Bad case 1: empty TYPE & DESCRIPTION columns
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="ProjectComponentDetail">
				<h1 style="margin:0 0 24px">AgentCard</h1>
				<table><thead><tr><th>PROP</th><th>TYPE</th><th>DESCRIPTION</th></tr></thead>
				<tbody><tr><td>agent</td><td></td><td></td></tr><tr><td>openChat</td><td></td><td></td></tr></tbody></table>
			</main>
		</body></html>`);
		const snap1 = await collectRenderedDomSnapshot(page, 'ProjectComponentDetail', false);
		const issues1 = auditRenderedDomIssues(snap1, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues1.some((i) => i.includes('Empty table column "TYPE"'))).toBe(true);

		// Bad case 2: single empty STEP cell + duplicate status word "active active"
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="ProjectFactoryDetail">
				<h1 style="margin:0 0 24px">ReadTasks</h1>
				<span class="status">active active</span>
				<table><thead><tr><th>STEP</th><th>DETAIL</th></tr></thead>
				<tbody><tr><td></td><td>Reads tasks from snapshot</td></tr><tr><td>format</td><td>Normalizes rows</td></tr></tbody></table>
			</main>
		</body></html>`);
		const snap2 = await collectRenderedDomSnapshot(page, 'ProjectFactoryDetail', false);
		const issues2 = auditRenderedDomIssues(snap2, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues2.some((i) => i.includes('Empty table cell in column "STEP" (row 1)'))).toBe(true);
		expect(issues2.some((i) => i.includes('Duplicate status word') && i.includes('active active'))).toBe(true);

		// Bad case 3: "Passed" badge AND separate "Passed" text element inside the same card
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="ProjectFactoryDetail">
				<h1 style="margin:0 0 24px">ReadTasks</h1>
				<article class="summary-card">
					<h2>Verification</h2>
					<span class="badge">Passed</span>
					<p class="detail">Last run</p>
					<span class="status-value">Passed</span>
				</article>
			</main>
		</body></html>`);
		const snapDupCard = await collectRenderedDomSnapshot(page, 'ProjectFactoryDetail', false);
		const issuesDupCard = auditRenderedDomIssues(snapDupCard, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issuesDupCard.some((i) => i.includes('Duplicate status word') && i.includes('Passed (x2 in card)'))).toBe(true);

		// Good case: populated table, single status word per card, and two separate cards each showing "Passed"
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<main data-part="ProjectFactoryDetail">
				<h1 style="margin:0 0 24px">ReadTasks</h1>
				<article class="card"><h2>Card 1</h2><span class="badge">Passed</span></article>
				<article class="card"><h2>Card 2</h2><span class="badge">Passed</span></article>
				<table><thead><tr><th>STEP</th><th>DETAIL</th></tr></thead>
				<tbody><tr><td>read-tasks</td><td>Reads tasks from snapshot</td></tr></tbody></table>
			</main>
		</body></html>`);
		const snap3 = await collectRenderedDomSnapshot(page, 'ProjectFactoryDetail', false);
		const issues3 = auditRenderedDomIssues(snap3, { expectedSections: [], componentKind: 'page', state: 'populated' });
		expect(issues3.some((i) => /Empty table|Duplicate status/.test(i))).toBe(false);
	} finally {
		await ctx.close();
	}
});
