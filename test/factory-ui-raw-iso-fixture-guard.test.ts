import { describe, expect, it } from 'vitest';
import {
	buildExplorerGallery,
	formatGalleryCaption
} from '../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';

describe('Gap 2: catch raw ISO dates in display fixture fields and format gallery captions', () => {
	it('formats capture timestamps in buildExplorerGallery captions while keeping ISO capturedAt', () => {
		const items = buildExplorerGallery({
			states: [{ id: 'populated', title: 'Populated' }],
			captures: [
				{
					state: 'populated',
					viewport: 'desktop',
					url: '/part-previews/sample-page-full.webp',
					build: 'v12',
					capturedAt: '2026-12-13T09:00:00.000Z'
				}
			]
		});
		const desktop = items.find((i) => i.device === 'desktop');
		expect(desktop?.missing).toBe(false);
		if (desktop && !desktop.missing) {
			expect(desktop.capturedAt).toBe('2026-12-13T09:00:00.000Z');
			expect(desktop.caption).toBe('Captured from build v12 at time Dec 13, 09:00');
			expect(desktop.caption).not.toContain('2026-12-13T09:00:00.000Z');
		}
		expect(
			formatGalleryCaption('Captured from build v12 at time 2026-12-13T09:00:00.000Z')
		).toBe('Captured from build v12 at time Dec 13, 09:00');
	});

	it('catches raw ISO date in sample display fixture fields (Attempt 2 gallery caption) before browser trip', () => {
		const pageComp = 'src/pages/ProjectPageDetail.svelte';
		const plan = {
			target: 'ProjectPageDetail',
			kind: 'page',
			bindings: [
				{
					kind: 'field',
					selector: 'main',
					label: 'Part',
					component: pageComp,
					prop: 'part',
					factory: 'ReadPartDetail',
					step: 'read-part-detail',
					port: 'part'
				}
			],
			states: [
				{
					name: 'populated',
					when: 'Part loaded',
					shows: 'Gallery with captures',
					fixtureProps: {
						[pageComp]: {
							part: {
								id: 'Home',
								title: 'Home',
								gallery: [
									{
										id: 'populated|desktop',
										capturedAt: '2026-12-13T09:00:00.000Z',
										caption: 'Captured from build v12 at time 2026-12-13T09:00:00.000Z',
										note: 'Captured from build v12 at time 2026-12-13T09:00:00.000Z'
									}
								]
							}
						}
					}
				}
			]
		};
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('caption') && i.includes('2026-12-13T09:00:00.000Z'))).toBe(true);
		expect(issues.some((i) => i.includes('note') && i.includes('2026-12-13T09:00:00.000Z'))).toBe(true);
		// Raw ISO in data timestamp field `capturedAt` is allowed (not flagged)
		expect(issues.some((i) => i.includes('.capturedAt'))).toBe(false);
	});
});
