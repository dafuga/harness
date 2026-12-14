import { describe, expect, it } from 'vitest';
import { stateFixtureIssues } from '../src/commands/development-tooling/factory-command/uiWiringStateFixtures';

describe('Gap 2: catch raw ISO dates in display fixture fields before browser trip', () => {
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
										capturedAt: 'Dec 13, 09:00',
										rawCapturedAt: '2026-12-13T09:00:00.000Z',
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
		// Raw ISO in data timestamp fields (rawCapturedAt / capturedAt) is allowed
		expect(issues.some((i) => i.includes('.rawCapturedAt'))).toBe(false);
	});

	it('passes when gallery caption and note carry human-readable time and raw ISO stays in rawCapturedAt', () => {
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
										capturedAt: 'Dec 13, 09:00',
										rawCapturedAt: '2026-12-13T09:00:00.000Z',
										caption: 'Captured from build v12 at time Dec 13, 09:00',
										note: 'Captured from build v12 at time Dec 13, 09:00'
									}
								]
							}
						}
					}
				}
			]
		};
		const issues = stateFixtureIssues(plan);
		expect(issues.some((i) => i.includes('raw ISO date'))).toBe(false);
	});
});
