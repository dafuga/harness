import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import PartInspectorSheet from '../../src/components/projects-sessions/hub-home/PartInspectorSheet.svelte';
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
		state: 'behind',
		behindCount: 1
	},
	build: {
		state: 'building',
		matchPercent: 59
	},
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
		expect(html).toContain('data-part="PartInspectorSheet"');
		expect(html).toContain('Empty part');
		expect(html).toContain('EmptyPart');
		expect(html).toContain('Commit not recorded');
		expect(html).toContain('Not built');
		expect(html).toContain('Not recorded');
		expect(html).toContain('None open');
		expect(html).toContain('History');
		expect(html).toContain('Go to page');
	});

	test('renders full part metadata, platform chips, tests, comments, and custom badge slots', () => {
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
			'Number tile',
			'Component',
			'NumberTile',
			'Harness Hub',
			'One big number with a label and a short status.',
			'70ab7c0',
			'Show the shared empty message',
			'1 commit behind main',
			'Building',
			'59% match',
			'iOS',
			'macOS',
			'Web',
			'On iOS',
			'Does not run on iOS',
			'3 of 3 passed',
			'1 open comment',
			'Can the Vault number stand out more?'
		]) {
			expect(html).toContain(token);
		}

		const slotted = render(PartInspectorSheet, {
			props: {
				part: PART_INFO,
				onClose: () => {},
				commitBadge: createRawSnippet(() => ({ render: () => '<span>SLOT_COMMIT_BADGE</span>' })),
				buildBadge: createRawSnippet(() => ({ render: () => '<span>SLOT_BUILD_BADGE</span>' }))
			}
		}).body;
		expect(slotted).toContain('SLOT_COMMIT_BADGE');
		expect(slotted).toContain('SLOT_BUILD_BADGE');
	});
});
