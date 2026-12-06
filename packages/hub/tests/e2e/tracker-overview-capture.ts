import { expect } from '../../../../test/support/browserTest';
import type { Page, TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ScenarioManifest } from '../../../../src/core/unitTypes';
import { buildStamp } from '../../../../src/utils/buildStamp';
import { recordCapture } from '../../../../src/utils/reports-media/record-capture/recordCapture';
import { pageWorkload } from '../../../desktop/tests/e2e/page-workload';
import type { Viewport } from './tracker-overview-fixture.types';

const scenario = JSON.parse(
	readFileSync(
		join(import.meta.dirname, '../../../../specification/scenarios/project-overview-hub-page.json'),
		'utf8'
	)
) as ScenarioManifest;

async function buildOf(page: Page): Promise<string> {
	const stamp = await page.locator('meta[name="harness-build"]').getAttribute('content');
	const buildId = buildStamp(stamp ?? undefined);
	if (process.env.HARNESS_VERIFY === '1') {
		expect(buildId, 'The compiled Hub page must carry its build identity').toBeTruthy();
		expect(process.env.HARNESS_VERIFY_REVISION).toMatch(/^[a-f0-9]{40}$/);
	}
	return buildId ?? 'unstamped';
}

export async function capture(page: Page, testInfo: TestInfo, state: string, viewport: Viewport) {
	await page.evaluate(() => document.fonts.ready);
	const buildId = await buildOf(page);
	const body = await page.screenshot({
		animations: 'disabled',
		caret: 'hide',
		fullPage: state === 'ready'
	});
	await testInfo.attach(`${state}-${viewport.id}.png`, { body, contentType: 'image/png' });
	recordCapture(
		{
			evidence: 'hub-overview-screens',
			kind: 'screenshot',
			state,
			viewport: viewport.id,
			file: `hub-tracker-overview-${state}-${viewport.id}.png`,
			mediaType: 'image/png',
			provenance: 'actual-capture',
			server: { buildId, revision: process.env.HARNESS_VERIFY_REVISION ?? '' },
			note: 'Actual compiled Hub page over synthetic tracker records; no live tracker read.'
		},
		body
	);
	await pageWorkload(page, scenario, { state, name: viewport.id, viewport: viewport.id, buildId });
}

export const overviewProjects = [
	'synthetic-sync',
	'synthetic-relay',
	'synthetic-docs',
	'synthetic-notes',
	'synthetic-release'
];

export function expectOverviewEmptyAfterLogout(
	page: Page,
	denial: string,
	projects: string[],
	ownerName: string
) {
	return Promise.all([
		expect(page.getByText(denial)).toBeVisible(),
		...projects.map((name) => expect(page.getByText(name, { exact: true })).toHaveCount(0)),
		expect(page.getByText(ownerName)).toHaveCount(0)
	]);
}
