import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	auditRenderedDomIssues,
	collectRenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { classifyUiPartKind } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';

let browser: Browser;
beforeAll(async () => {
	const chromium = await loadChromium(process.cwd());
	browser = await chromium.launch({ chromiumSandbox: true });
}, 30_000);

afterAll(async () => {
	await browser?.close();
});

test('classifyUiPartKind distinguishes pages, cards, headings, and shells from plan target path', () => {
	expect(classifyUiPartKind('ProjectCard', 'packages/reports/src/built/components/ProjectCard.svelte')).toBe('card');
	expect(classifyUiPartKind('AgentCard', 'packages/reports/src/built/components/AgentCard.svelte')).toBe('card');
	expect(classifyUiPartKind('FeedbackWidget', 'packages/reports/src/built/components/FeedbackWidget.svelte')).toBe('card');
	expect(classifyUiPartKind('PageHeading', 'packages/reports/src/built/components/PageHeading.svelte')).toBe('heading');
	expect(classifyUiPartKind('HubPagesShell', 'packages/reports/src/built/components/HubPagesShell.svelte')).toBe('shell');
	expect(classifyUiPartKind('HubProjectsPage', 'packages/reports/src/built/pages/HubProjectsPage.svelte')).toBe('page');
	expect(classifyUiPartKind('ProjectPages', 'src/pages/ProjectPages.svelte')).toBe('page');
	expect(classifyUiPartKind('ProjectCard')).toBe('card');
});

test('023542/Projects ProjectCard: round 0 (no h1) passes; last round (hidden h1) is refused', async () => {
	const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } });
	const page = await context.newPage();
	try {
		// Round 0 shape: clean ProjectCard with <h2> and no <h1>
		await page.setContent(`<!doctype html><html><body style="font-family:-apple-system,sans-serif">
			<article data-part="ProjectCard" style="width:320px;padding:20px;background:#fafcfe;color:#0d1a26">
				<h2>Harness</h2>
				<p>Autonomous workspace</p>
			</article>
		</body></html>`);
		const snapRound0 = await collectRenderedDomSnapshot(page, 'ProjectCard', false);
		const issuesRound0 = auditRenderedDomIssues(snapRound0, {
			expectedSections: [],
			componentKind: classifyUiPartKind('ProjectCard', 'packages/reports/src/built/components/ProjectCard.svelte'),
			state: 'populated'
		});
		expect(issuesRound0.some((i) => /Missing <h1>|must not render <h1>/i.test(i))).toBe(false);

		// Last round shape: ProjectCard with hidden <h1 class="visually-hidden">Project details</h1>
		await page.setContent(`<!doctype html><html><head><style>
			.visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); border:0; }
		</style></head><body style="font-family:-apple-system,sans-serif">
			<article data-part="ProjectCard" style="width:320px;padding:20px;background:#fafcfe;color:#0d1a26">
				<h1 class="visually-hidden">Project details</h1>
				<h2>Harness</h2>
				<p>Autonomous workspace</p>
			</article>
		</body></html>`);
		const snapLast = await collectRenderedDomSnapshot(page, 'ProjectCard', false);
		const issuesLast = auditRenderedDomIssues(snapLast, {
			expectedSections: [],
			componentKind: classifyUiPartKind('ProjectCard', 'packages/reports/src/built/components/ProjectCard.svelte'),
			state: 'populated'
		});
		expect(issuesLast.some((i) => i.includes('Non-page component must not render <h1>'))).toBe(true);
	} finally {
		await context.close();
	}
});
