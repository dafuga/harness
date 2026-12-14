import { describe, expect, it } from 'vitest';
import {
	checkApi500ErrorState,
	checkDisabledButtonsHaveReason,
	checkSampleDataBanner,
	normalizeBaseUrl,
	parseDeployDoc
} from '../scripts/verify-v7-acceptance.helpers';

const SAMPLE_DEPLOY = `
| Page | Route | Receipt status | Data mode | Model | Receipt path |
| --- | --- | --- | --- | --- | --- |
| HubPagesShell | shell | PASSED | - | muse-ember-1.1 | /x |
| Home | \`/preview/home\` | NOT BUILT | coming-soon | - | - |
| Tasks | \`/preview/tasks\` | PASSED | live | muse-ember-1.1 | /x |
| Vault | \`/preview/vault\` | PASSED | sample | muse-ember-1.1 | /x |
`;

describe('verify-v7-acceptance helpers', () => {
	it('parses DEPLOY.md page table routes and data modes', () => {
		expect(parseDeployDoc(SAMPLE_DEPLOY)).toEqual([
			{ page: 'Home', route: '/preview/home', dataMode: 'coming-soon' },
			{ page: 'Tasks', route: '/preview/tasks', dataMode: 'live' },
			{ page: 'Vault', route: '/preview/vault', dataMode: 'sample' }
		]);
	});

	it('enforces Sample data banner presence strictly on sample pages and absence on live pages', () => {
		const live = { page: 'Tasks', route: '/preview/tasks', dataMode: 'live' as const };
		const sample = { page: 'Vault', route: '/preview/vault', dataMode: 'sample' as const };
		expect(checkSampleDataBanner(live, 'Tasks list')).toBeUndefined();
		expect(checkSampleDataBanner(live, 'Sample data — Tasks list')?.check).toBe('sample-data-label');
		expect(checkSampleDataBanner(sample, 'Sample data — Vault requests')).toBeUndefined();
		expect(checkSampleDataBanner(sample, 'Vault requests')?.check).toBe('sample-data-label');
	});

	it('requires disabled buttons to provide a reason and API 500 to show error + Retry', () => {
		expect(
			checkDisabledButtonsHaveReason('/preview/tasks', 'desktop', [
				{ text: 'New task', id: 'new-task', disabled: true, reason: '' },
				{ text: 'Archive', id: 'arch', disabled: true, reason: 'Not yet wired' }
			])
		).toHaveLength(1);
		expect(checkApi500ErrorState('/preview/tasks', 'No tasks yet', [])?.check).toBe('api-500-error-retry');
		expect(checkApi500ErrorState('/preview/tasks', 'Unable to load tasks', ['Retry'])).toBeUndefined();
		expect(normalizeBaseUrl('https://hub-fmpprv.dafuga-harness.pages.dev/')).toBe(
			'https://hub-fmpprv.dafuga-harness.pages.dev'
		);
	});
});
