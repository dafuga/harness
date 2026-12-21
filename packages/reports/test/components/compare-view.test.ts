import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import CompareView from '../../src/components/projects-sessions/hub-home/CompareView.svelte';
import {
	computeSpotCoordinates,
	leftPageChipLabel,
	shouldShowCompareBefore,
	syncScrollOffset,
	type ScrollSyncState
} from '../../src/components/projects-sessions/hub-home/CompareView';
import type {
	CompareCommentProgress,
	CompareProjection
} from '../../src/components/projects-sessions/hub-home/CompareView.types';

const PROGRESS_DONE: CompareCommentProgress = {
	steps: [
		{ label: 'Comment sent', state: 'done', spinning: false },
		{ label: 'Session changed it', state: 'done', spinning: false },
		{ label: 'Version 2.15.2 is ready', state: 'done', spinning: false },
		{ label: 'Shown in Compare', state: 'done', spinning: false }
	],
	currentStep: 4,
	waitingForOk: false,
	readyVersion: '2.15.2',
	compareBeforeKey: 'b:2.15.1'
};

const BASE_PROJECTION: CompareProjection = {
	projectId: 'buildflexity',
	left: {
		key: 'e:prod',
		kind: 'environment',
		label: 'Production 2.15.0',
		version: '2.15.0',
		available: true,
		unavailableReason: null,
		fallbackKey: null,
		fallbackLabel: null,
		isFresh: false
	},
	right: {
		key: 'e:staging',
		kind: 'environment',
		label: 'Staging 2.15.1',
		version: '2.15.1',
		available: true,
		unavailableReason: null,
		fallbackKey: null,
		fallbackLabel: null,
		isFresh: true
	},
	sameVersion: false,
	sync: true,
	leftPageIndex: 0,
	missingPageTitle: null,
	availableLeftPages: [
		{ name: 'Downloads', index: 0 },
		{ name: 'QA checklist', index: 1 }
	],
	leftDeviceOverride: null,
	timelineSingleSideOnly: false,
	picker: {
		environments: [
			{
				id: 'prod',
				key: 'e:prod',
				name: 'Production',
				version: '2.15.0',
				tone: 'ok',
				subtitle: 'Version 2.15.0 · live'
			}
		],
		builds: [],
		prototypeVersions: []
	},
	commentProgress: null
};

const previewSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<div class="mock-preview">${text}</div>` }));

describe('CompareView helpers', () => {
	test('formats left page and screen size chip label', () => {
		expect(leftPageChipLabel(BASE_PROJECTION.availableLeftPages, 0, 'auto')).toBe('Downloads');
		expect(leftPageChipLabel(BASE_PROJECTION.availableLeftPages, 1, 'phone')).toBe(
			'QA checklist, Phone'
		);
		expect(leftPageChipLabel([], -1, 'tablet')).toBe('Page, Tablet');
	});

	test('synchronizes scroll offsets and mutes echo within 120ms', () => {
		const a = { scrollTop: 240, scrollLeft: 10 };
		const b = { scrollTop: 0, scrollLeft: 0 };
		const state: ScrollSyncState = { muted: null, until: 0 };
		expect(syncScrollOffset(a, b, state, 100)).toBe(true);
		expect(b).toEqual({ scrollTop: 240, scrollLeft: 10 });
		b.scrollTop = 260;
		expect(syncScrollOffset(b, a, state, 150)).toBe(false);
		expect(a.scrollTop).toBe(240);
		expect(syncScrollOffset(b, a, state, 250)).toBe(true);
		expect(a.scrollTop).toBe(260);
	});

	test('clamps fractional spot coordinates to [0, 1] and defaults degenerate rects', () => {
		const rect = { left: 100, top: 100, width: 200, height: 400 };
		expect(computeSpotCoordinates(150, 200, rect)).toEqual({ x: 0.25, y: 0.25 });
		expect(computeSpotCoordinates(50, 600, rect)).toEqual({ x: 0, y: 1 });
		expect(computeSpotCoordinates(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
			x: 0.5,
			y: 0.5
		});
	});

	test('shows Compare with version before only at step 4 when left differs', () => {
		expect(shouldShowCompareBefore(PROGRESS_DONE, 'e:prod')).toBe(true);
		expect(shouldShowCompareBefore(PROGRESS_DONE, 'b:2.15.1')).toBe(false);
		expect(shouldShowCompareBefore({ ...PROGRESS_DONE, currentStep: 3 }, 'e:prod')).toBe(false);
	});
});

describe('CompareView rendering', () => {
	test('renders live preview slots, headers, New badge, and commentMode spot overlays', () => {
		const html = render(CompareView, {
			props: {
				projection: BASE_PROJECTION,
				isApp: true,
				leftPreview: previewSnippet('LEFT_CONTENT'),
				rightPreview: previewSnippet('RIGHT_CONTENT'),
				pins: previewSnippet('PIN_1')
			}
		}).body;
		for (const token of [
			'id="cvl"',
			'id="cvr"',
			'id="cva"',
			'id="pvc"',
			'id="pvp"',
			'Production 2.15.0',
			'Staging 2.15.1',
			'New',
			'You are working on this one',
			'In sync',
			'Comment',
			'LEFT_CONTENT',
			'RIGHT_CONTENT',
			'PIN_1'
		]) {
			expect(html).toContain(token);
		}
		expect(html).not.toContain('data-spot-overlay');
		const commentModeHtml = render(CompareView, {
			props: {
				projection: BASE_PROJECTION,
				commentMode: true,
				leftPreview: previewSnippet('LEFT_CONTENT'),
				rightPreview: previewSnippet('RIGHT_CONTENT')
			}
		}).body;
		expect(commentModeHtml).toContain('data-spot-overlay="left"');
		expect(commentModeHtml).toContain('data-spot-overlay="right"');
		expect(commentModeHtml).toContain('Pick a spot on Production 2.15.0 to comment');
		expect(commentModeHtml).toContain('Pick a spot on Staging 2.15.1 to comment');
	});
});

describe('CompareView fallback states', () => {
	test('renders same-version label, missing page state, timeline single-side, and fallback card', () => {
		const same = render(CompareView, {
			props: { projection: { ...BASE_PROJECTION, sameVersion: true, sync: false } }
		}).body;
		expect(same).toContain('Same version on both sides');
		expect(same).toContain('Sync off');
		expect(same).toContain('Page and size of this side');
		const missing = render(CompareView, {
			props: {
				projection: { ...BASE_PROJECTION, leftPageIndex: -1, missingPageTitle: 'Job sites' }
			}
		}).body;
		expect(missing).toContain('Job sites is not in Production 2.15.0');
		expect(missing).toContain('QA checklist');
		const timeline = render(CompareView, {
			props: { projection: { ...BASE_PROJECTION, timelineSingleSideOnly: true } }
		}).body;
		expect(timeline).toContain('The timeline plays on one side');
		const unavailable = render(CompareView, {
			props: {
				projection: {
					...BASE_PROJECTION,
					left: {
						...BASE_PROJECTION.left,
						available: false,
						unavailableReason: 'Old build stopped.',
						fallbackKey: 'b:2.14.2',
						fallbackLabel: 'Compare with 2.14.2'
					}
				}
			}
		}).body;
		expect(unavailable).toContain('Old build stopped.');
		expect(unavailable).toContain('Compare with 2.14.2');
	});

	test('renders comment progress steps, Compare before button, and VersionPicker sheet', () => {
		const html = render(CompareView, {
			props: {
				projection: { ...BASE_PROJECTION, commentProgress: PROGRESS_DONE },
				pickerOpen: true,
				pickerTab: 'env'
			}
		}).body;
		expect(html).toContain('Progress of this comment');
		expect(html).toContain('data-harness-component="step-list"');
		expect(html).toContain('Compare with the version before');
		expect(html).toContain('data-part="VersionPicker"');
		expect(html).toContain('cv-root cmp sh');
	});

	test('disables spot comment overlays while labelsOn is active and keeps platform attribute', () => {
		const html = render(CompareView, {
			props: {
				projection: BASE_PROJECTION,
				commentMode: true,
				labelsOn: true,
				platform: { id: 'ios', name: 'iOS', status: 'Live', hasUi: true },
				leftPreview: previewSnippet('LEFT_CONTENT'),
				rightPreview: previewSnippet('RIGHT_CONTENT')
			}
		}).body;
		expect(html).toContain('data-labels-on="true"');
		expect(html).toContain('data-platform="ios"');
		expect(html).toContain('cv-root cmp lbl');
		expect(html).not.toContain('data-spot-overlay');
	});
});
