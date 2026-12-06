import { expect, type Page } from '@playwright/test';
import { at, explorer, tip, verdict } from './explorer';
import { seeded, short } from './harnessHistory';

const { commits, keptBranch } = seeded();
const { explorerBranch, explorerUnits: units } = explorer();
const scale = `http://127.0.0.1:${Number(process.env.HARNESS_CONSOLE_E2E_SCALE_PORT || 5593)}`;
const content = (page: Page) => page.locator('.ex-content');
const titled = (page: Page, name: string) =>
	expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

const measured = async (page: Page, emitted = false) => {
	await expect(page.getByRole('region', { name: 'Size', exact: true })).toHaveCount(0);
	const profile = page.getByRole('region', { name: 'Performance profile', exact: true });
	await expect(profile).toBeVisible();
	for (const label of ['Source size', 'Complexity', ...(emitted ? ['Emitted size'] : [])])
		await expect(profile).toContainText(label);
};

async function showContract(page: Page, commit = false, example = false): Promise<void> {
	const path = `functions/${units.slugify}?tab=contract`;
	await page.goto(commit ? at('main', commits.approved, path) : tip(explorerBranch, path));
	const contract = page.getByRole('region', { name: 'Contract', exact: true });
	await expect(contract).toBeVisible();
	if (!example) return;
	await contract
		.getByRole('button', { name: /^View example for / })
		.first()
		.click();
	await expect(page.getByRole('dialog')).toBeVisible();
}

/** Core entity, revision, measurement, and scale states of the explorer scenario. */
export const coreStates: Record<string, (page: Page) => Promise<void>> = {
	contract: (page) => showContract(page),
	'contract-commit': (page) => showContract(page, true),
	'contract-example': (page) => showContract(page, false, true),
	'contract-example-commit': (page) => showContract(page, true, true),
	// The six categories, pages first, at a verified commit.
	async pages(page) {
		await page.goto(at('main', commits.approved, 'pages'));
		await titled(page, 'Pages');
	},
	// One current screenshot of a page at a branch tip that was verified.
	async 'page-current'(page) {
		await page.goto(tip(explorerBranch, `pages/${units.page}`));
		await expect(page.locator('.ex-pane figcaption strong')).toHaveText(short(commits.approved));
	},
	// The parent's and the selected commit's screenshots of the same state and viewport.
	async 'page-commit'(page) {
		await page.goto(at(keptBranch, commits.twin, `pages/${units.page}`));
		await expect(
			page.getByRole('figure', { name: `After · ${short(commits.twin)}` })
		).toBeVisible();
	},
	// The former address opens Overview; a page shows Uses and has no Used In direction.
	async relationships(page) {
		await page.goto(at('main', commits.approved, `pages/${units.page}?tab=relationships`));
		await expect(page.getByRole('tab', { name: 'Overview', exact: true })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page.getByRole('tab', { name: 'Used In', exact: true })).toHaveCount(0);
		await expect(page.getByRole('tab', { name: 'Uses', exact: true })).toBeVisible();
	},
	// What uses a component, the page that shows it too, in a section of its own.
	async 'used-in'(page) {
		await page.goto(at('main', commits.approved, `components/${units.list}?tab=used-in`));
		await expect(content(page).getByRole('region', { name: 'Used In', exact: true })).toBeVisible();
	},
	// What a page uses, kind by kind, in a section of its own.
	async uses(page) {
		await page.goto(at('main', commits.approved, `pages/${units.page}?tab=uses`));
		await expect(content(page).getByRole('region', { name: 'Uses', exact: true })).toBeVisible();
	},
	async component(page) {
		await page.goto(at('main', commits.approved, `components/${units.list}`));
		await titled(page, 'TitleList');
	},
	// A function whose recorded end-to-end result changed against its parent.
	async function(page) {
		await page.goto(at('main', commits.shout, `functions/${units.slugify}`));
		await expect(
			content(page).getByRole('status').filter({ hasText: 'Behavior changed' })
		).toBeVisible();
	},
	async service(page) {
		await page.goto(at('main', commits.approved, 'services/service.clock'));
		await titled(page, 'ClockService');
	},
	async config(page) {
		await page.goto(at('main', commits.approved, `configs/${units.config}`));
		await titled(page, 'titlesConfig');
	},
	// Details open on the contract; no file of the unit is shown.
	async details(page) {
		await page.goto(at('main', commits.approved, `functions/${units.slugify}/details`));
		await expect(
			content(page).getByRole('heading', { name: 'Contract', exact: true })
		).toBeVisible();
	},
	// Source is shown only here, after it was asked for.
	async source(page) {
		await page.goto(at('main', commits.approved, `functions/${units.slugify}/details?tab=source`));
		await expect(content(page).getByText('src/utils/slugify.ts').first()).toBeVisible();
	},
	// The commits that changed a function, with its growth and the approval of it.
	async history(page) {
		await page.goto(at('main', commits.approved, `functions/${units.slugify}/history`));
		await expect(content(page).getByText('Budget increase approved').first()).toBeVisible();
	},
	// Recorded audio with its transcript, in the tests of the service it belongs to.
	async media(page) {
		await page.goto(at('main', commits.approved, `services/${units.service}`));
		await expect(content(page).getByText('Synthetic test tone. No speech.').first()).toBeVisible();
	},
	// Audio the newest record rejected: it stays to be seen and fails the service.
	async rejected(page) {
		await page.goto(at('main', commits.restated, `services/${units.service}`));
		await expect(
			content(page)
				.getByText(/Rejected capture/)
				.first()
		).toBeVisible();
	},
	// A tip nobody verified: nothing is assumed to pass.
	async gap(page) {
		await page.goto(tip('main', `functions/${units.slugify}`));
		await expect(verdict(page, 'Evidence missing').first()).toBeVisible();
	},
	// What a commit removed is shown from its parent; a private helper at its own address.
	async removed(page) {
		await page.goto(at('main', commits.removed, 'functions/function.extra'));
		await expect(page.getByRole('button', { name: 'Removed at this commit' })).toBeVisible();
		await titled(page, 'extra');
		await expect(page.getByRole('heading', { name: 'Not at this revision' })).toHaveCount(0);
	},
	// An entity that is not at a revision stays absent; no other revision is shown.
	async missing(page) {
		await page.goto(at('main', commits.baseline, 'functions/function.extra'));
		await expect(
			page.getByText('Nothing from another revision is shown in its place.')
		).toBeVisible();
	},
	// Complexity nobody counted: unavailable and not frozen, never zero.
	async unavailable(page) {
		await page.goto(
			at(keptBranch, commits.measured, 'functions/kernel.counter/details?tab=measurements')
		);
		await measured(page);
	},
	// Each emitted size with the limit of its own target.
	async emitted(page) {
		await page.goto(
			at(keptBranch, commits.packed, 'functions/function.packer/details?tab=measurements')
		);
		await measured(page, true);
	},
	// An output that is no longer built: unavailable with its reason.
	async 'emitted-gone'(page) {
		await page.goto(
			at(keptBranch, commits.vanished, 'functions/function.packer/details?tab=measurements')
		);
		await measured(page, true);
	},
	// A catalog of several hundred generated units.
	async hundreds(page) {
		await page.goto(`${scale}${tip('main', 'functions')}`);
		await titled(page, 'Helpers');
		const catalog = content(page);
		const cards = catalog.getByRole('article');
		const more = catalog.getByRole('button', { name: /^View more\b/i });
		const batchSize = 60;
		await expect(cards).toHaveCount(batchSize);
		for (let count = 2 * batchSize; count <= 420; count += batchSize) {
			await more.click();
			await expect(cards).toHaveCount(count);
		}
		await page.getByRole('heading', { level: 1, name: 'Helpers' }).scrollIntoViewIfNeeded();
	}
};
