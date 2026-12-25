// @harness-uid u_lamjmxu6uo
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
const root = resolve('.cache/harness/rbscd6');
function compose(...args: string[]) {
	const raw = execFileSync('bun', ['src/cli/index.ts', 'design', 'compose', ...args, '--json'], {
		encoding: 'utf8',
		env: { ...process.env, HARNESS_ANALYTICS_DISABLED: '1' },
		stdio: 'pipe'
	});
	return JSON.parse(raw);
}
const source = readFileSync(root + '/design.html');
if (!existsSync(root + '/reviews.json'))
	writeFileSync(
		root + '/reviews.json',
		JSON.stringify({
			summary: 'Six release checks across three projects',
			items: [
				{
					id: 'nav',
					title: 'Review mobile navigation',
					category: 'Harness',
					description:
						'Check the tab bar and the profile menu on narrow screens before signing off.',
					status: 'Waiting for review',
					progress: 80
				},
				{
					id: 'cache',
					title: 'Verify offline downloads',
					category: 'TrellisPilot',
					description: 'Confirm that interrupted downloads resume after the app reconnects.',
					status: 'In progress',
					progress: 60
				},
				{
					id: 'report',
					title: 'Approve the release notes',
					category: 'Marlin',
					description:
						'Confirm that the release notes cover the new permissions and recovery steps.',
					status: 'Complete',
					progress: 100
				},
				{
					id: 'store',
					title: 'Review data permissions',
					category: 'Harness',
					description: 'Check which fields a signed-in reviewer can read and update.',
					status: 'Waiting for review',
					progress: 75
				},
				{
					id: 'detail',
					title: 'Test the plan details',
					category: 'TrellisPilot',
					description: 'Open a plan from the keyboard and return to the same item in the list.',
					status: 'Complete',
					progress: 100
				},
				{
					id: 'sync',
					title: 'Check sync after reconnecting',
					category: 'Marlin',
					description: 'Verify that a repeated update creates one receipt and one change.',
					status: 'In progress',
					progress: 40
				}
			]
		})
	);
const first = compose(
	'ReleaseReviews',
	'--reference',
	'Platforms',
	'Plans',
	'Projects',
	'--layout',
	'ReviewGrid',
	'--data',
	root + '/reviews.json',
	'--screenshots'
);
assert(first.components.includes('ProjectsPageSkeleton'));
const second = compose('Milestones', '--reference', 'ReleaseReviews', '--layout', 'ReviewGrid');
assert.equal(second.created, false);
assert.equal(first.layout, second.layout);
const third = compose(
	'Decisions',
	'--reference',
	'Agents',
	'--pattern',
	'list',
	'--layout',
	'DecisionList'
);
assert.equal(third.components.includes('ProjectsPageSkeleton'), false);
assert.deepEqual(readFileSync(root + '/design.html'), source);
assert.throws(() => compose('InvalidReference', '--reference', 'NotARealPage'));
assert.throws(() => compose('Conflicting', '--layout', 'ReviewGrid', '--pattern', 'list'));
const browser = await chromium.launch();
try {
	const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
	page.setDefaultTimeout(4000);
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	for (const [result, title, grid] of [
		[first, 'Release Reviews', true],
		[second, 'Milestones', true],
		[third, 'Decisions', false]
	] as const) {
		await page.goto(pathToFileURL(result.file).href);
		await page.getByRole('heading', { name: title, exact: true }).waitFor();
		const cards = page.locator('[data-part=TaskCard]');
		assert.equal(await cards.count(), result === first ? 6 : 3);
		assert.equal(
			(await cards.first().boundingBox())!.y === (await cards.nth(1).boundingBox())!.y,
			grid
		);
		await cards.first().getByRole('button').click();
		await page.getByRole('dialog').waitFor();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Hide completed' }).click();
		assert.equal(await cards.count(), result === first ? 4 : 2);
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(pathToFileURL(first.file).href);
	await page.waitForSelector('body[data-ready=default]');
	assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	assert.equal(
		await page.locator('.hs-page-head').getByText('Schedules', { exact: true }).isVisible(),
		false
	);
	await page.getByRole('heading', { name: 'Release Reviews' }).waitFor();
	await page.goto('about:blank');
	await page.goto(pathToFileURL(first.file).href + '#loading');
	await page.locator('.proj-sk-card').first().waitFor();
	assert.deepEqual(errors, []);
	console.log(
		'References, inherited grid and list, modal, filtering, phone and negative checks passed',
		first
	);
} finally {
	await browser.close();
}
