import { expect, type Page } from '@playwright/test';
import { at } from './explorer';
import { seeded } from './harnessHistory';

const { commits, keptBranch } = seeded();

const measured = async (page: Page, emitted = false) => {
	await expect(page.getByRole('region', { name: 'Size', exact: true })).toHaveCount(0);
	const profile = page.getByRole('region', { name: 'Performance profile', exact: true });
	await expect(profile).toBeVisible();
	for (const label of ['Source size', 'Complexity', ...(emitted ? ['Emitted size'] : [])])
		await expect(profile).toContainText(label);
};

export const measurementStates: Record<string, (page: Page) => Promise<void>> = {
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
	}
};
