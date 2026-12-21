import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import CompareView from '../../src/components/projects-sessions/hub-home/CompareView.svelte';
import { isVisualReview } from '../../src/components/projects-sessions/hub-home/CompareView';
import type { CompareProjection } from '../../src/components/projects-sessions/hub-home/CompareView.types';
import {
	buildPartTappedMessage,
	parsePartTappedMessage
} from '../../src/components/projects-sessions/hub-home/previewOverlay';

const PROJECTION: CompareProjection = {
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
	availableLeftPages: [{ name: 'Downloads', index: 0 }],
	leftDeviceOverride: null,
	timelineSingleSideOnly: false,
	picker: { environments: [], builds: [], prototypeVersions: [] },
	commentProgress: null
};

const snippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<div data-m="NumberTile">${text}</div>` }));

describe('CompareView labels and platform integration', () => {
	test('disables spot comment overlays while labelsOn is active and keeps platform attribute', () => {
		const html = render(CompareView, {
			props: {
				projection: PROJECTION,
				commentMode: true,
				labelsOn: true,
				platform: { id: 'ios', name: 'iOS', status: 'Live', hasUi: true },
				leftPreview: snippet('LEFT_CONTENT'),
				rightPreview: snippet('RIGHT_CONTENT')
			}
		}).body;
		expect(html).toContain('data-labels-on="true"');
		expect(html).toContain('data-platform="ios"');
		expect(html).toContain('cv-root cmp lbl');
		expect(html).not.toContain('data-spot-overlay');
	});

	test('rejects unsafe direct DOM part names through parsePartTappedMessage', () => {
		expect(
			parsePartTappedMessage(
				buildPartTappedMessage({
					part: 'NumberTile',
					project: 'buildflexity',
					from: 'app',
					side: 'left'
				})
			)
		).not.toBeNull();
		for (const bad of ['', '../etc', 'bad name', 'a'.repeat(61)]) {
			expect(
				parsePartTappedMessage(
					buildPartTappedMessage({ part: bad, project: 'buildflexity', from: 'app' })
				)
			).toBeNull();
		}
	});
});

test('validates visual review payloads before rendering the review dialog', () => {
	expect(
		isVisualReview({
			key: 'rev-1',
			id: 'component-CompareView-default-phone',
			version: 'v1',
			reference: 'ref',
			actual: 'act',
			diff: 'dif'
		})
	).toBe(true);
	expect(isVisualReview(null)).toBe(false);
	expect(
		isVisualReview({ environmentsInOrder: [], scenes: [], voices: [], available: false })
	).toBe(false);
	expect(
		isVisualReview({ key: '', id: 'x', version: 'v1', reference: '', actual: '', diff: '' })
	).toBe(false);
});
