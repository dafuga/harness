import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import PartInspectorSheet from '../../src/components/projects-sessions/hub-home/PartInspectorSheet.svelte';
import { createRawSnippet } from 'svelte';
import type { PreviewPartInfo } from '../../src/components/projects-sessions/hub-home/previewHeader.types';

const PART_INFO: PreviewPartInfo = {
	id: 'NumberTile',
	name: 'Number tile',
	kind: 'Component',
	projectId: 'harness',
	projectName: 'Harness Hub',
	summary: 'One big number with a label and a short status.',
	commit: {
		sha: '70ab7c0',
		message: 'Show the shared empty message',
		author: 'Contributor',
		time: 'today 08:40',
		branch: 'main'
	},
	commitState: { state: 'behind', behindCount: 1 },
	build: { partId: 'NumberTile', status: 'building', matchPercent: 59 },
	platforms: [
		{ id: 'ios', name: 'iOS' },
		{ id: 'macos', name: 'macOS' },
		{ id: 'web', name: 'Web' }
	],
	tests: { passed: 3, total: 3, sha: '70ab7c0' },
	openCommentCount: 1,
	commentPreviews: ['Can the Vault number stand out more?']
};

describe('PartInspectorSheet', () => {
	test('renders empty states cleanly without fabricated data', () => {
		const html = render(PartInspectorSheet, {
			props: {
				part: {
					id: 'EmptyPart',
					name: 'Empty part',
					kind: 'Component',
					projectId: 'harness',
					projectName: 'Harness Hub'
				},
				onClose: () => {}
			}
		}).body;
		for (const token of [
			'data-part="PartInspectorSheet"',
			'Empty part',
			'EmptyPart',
			'Commit not recorded',
			'Not built',
			'Not recorded',
			'None open',
			'History',
			'Go to page'
		]) {
			expect(html).toContain(token);
		}
	});
});

describe('PartInspectorSheet details', () => {
	test('renders CommitBadge, BuildBadge, platforms, tests, and comments', () => {
		const html = render(PartInspectorSheet, {
			props: {
				part: PART_INFO,
				platformName: 'iOS',
				platformNote: 'Does not run on iOS',
				onClose: () => {},
				onOpenHistory: () => {},
				onGoToPage: () => {}
			}
		}).body;
		for (const token of [
			'data-part="CommitBadge"',
			'data-part="BuildBadge"',
			'70ab7c0',
			'Show the shared empty message',
			'1 commit behind main',
			'Building',
			'59% match',
			'iOS',
			'macOS',
			'Web',
			'Does not run on iOS',
			'data-part="TestStatusBadge"',
			'Tested on this version',
			'3 of 3 unit tests passed',
			'1 open comment',
			'Can the Vault number stand out more?'
		]) {
			expect(html).toContain(token);
		}
	});
});

describe('PartInspectorSheet slots', () => {
	test('supports custom commitBadge and buildBadge override slots', () => {
		const slotted = render(PartInspectorSheet, {
			props: {
				part: PART_INFO,
				onClose: () => {},
				commitBadge: createRawSnippet(() => ({ render: () => '<span>SLOT_COMMIT_BADGE</span>' })),
				buildBadge: createRawSnippet(() => ({ render: () => '<span>SLOT_BUILD_BADGE</span>' })),
				testStatusBadge: createRawSnippet(() => ({
					render: () => '<span>SLOT_TEST_BADGE</span>'
				}))
			}
		}).body;
		expect(slotted).toContain('SLOT_COMMIT_BADGE');
		expect(slotted).toContain('SLOT_BUILD_BADGE');
		expect(slotted).toContain('SLOT_TEST_BADGE');
	});
});

test('PartInspectorSheet renders Design match rounds when present on part.build', () => {
	const html = render(PartInspectorSheet, {
		props: {
			part: {
				...PART_INFO,
				build: {
					partId: 'PlansPage',
					status: 'built-match',
					matchPercent: 98,
					designMatch: {
						model: 'gemini-4-neon',
						targetPercent: 98,
						maxRounds: 5,
						status: 'matched',
						finalMatchPercent: 98.4,
						totalElapsedMs: 3200,
						rounds: [
							{
								round: 1,
								matchPercent: 74.0,
								elapsedMs: 1200,
								targetPercent: 98,
								targetMet: false
							},
							{ round: 2, matchPercent: 98.4, elapsedMs: 2000, targetPercent: 98, targetMet: true }
						]
					}
				}
			},
			onClose: () => {}
		}
	}).body;
	expect(html).toContain('Design match');
	expect(html).toContain('R1 74.0% (1.2s)');
	expect(html).toContain('R2 98.4% (2.0s)');
	expect(html).toContain('Target 98% · 3.2s · gemini-4-neon');
});
