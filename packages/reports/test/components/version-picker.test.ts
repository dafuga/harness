import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import VersionPicker from '../../src/components/projects-sessions/hub-home/VersionPicker.svelte';
import {
	defaultPickerTab,
	emptyPickerMessage,
	formatBuildSubtitle,
	formatBuildTitle,
	formatNearestBuildLabel,
	formatPrototypeTitle,
	groupPrototypeVersions,
	mapToneToDot
} from '../../src/components/projects-sessions/hub-home/VersionPicker';
import type { ComparePickerOptions } from '../../src/components/projects-sessions/hub-home/VersionPicker.types';

const SAMPLE_OPTIONS: ComparePickerOptions = {
	environments: [
		{
			id: 'staging',
			key: 'e:staging',
			name: 'Staging',
			version: '2.15.1',
			tone: 'ok',
			subtitle: 'Version 2.15.1 · today, 09:10 · staging.example.test'
		},
		{
			id: 'prod',
			key: 'e:prod',
			name: 'Production',
			tone: 'muted',
			subtitle: 'Not live yet',
			soon: true
		}
	],
	builds: [
		{
			version: '2.15.1',
			key: 'b:2.15.1',
			commit: '9f3c2ab',
			builtAt: 'today, 09:10',
			note: 'Download big files in small groups',
			openable: true,
			environments: ['Staging']
		},
		{
			version: '2.14.1',
			key: 'b:2.14.1',
			commit: '61fe2b8',
			builtAt: 'Thu 10 Dec',
			note: 'Clearer error when a photo fails',
			openable: false,
			unavailableReason: 'This old build no longer starts.',
			nearestKey: 'b:2.14.2',
			environments: []
		}
	],
	prototypeVersions: [
		{
			planId: 'p1',
			planTitle: 'Offline downloads',
			version: '2',
			key: 'p:p1:2',
			latest: true,
			note: 'Progress bar under the title'
		},
		{
			planId: 'p1',
			planTitle: 'Offline downloads',
			version: '1',
			key: 'p:p1:1',
			latest: false,
			note: 'First design'
		},
		{
			planId: 'p2',
			planTitle: 'QA checklist',
			version: '1',
			key: 'p:p2:1',
			latest: true,
			note: 'First design'
		}
	]
};

describe('VersionPicker helpers', () => {
	test('maps compare keys to the matching default tab', () => {
		expect(defaultPickerTab('e:staging')).toBe('env');
		expect(defaultPickerTab('b:2.15.1')).toBe('build');
		expect(defaultPickerTab('p:p1:2')).toBe('proto');
	});

	test('groups prototype versions by planId preserving order', () => {
		const groups = groupPrototypeVersions(SAMPLE_OPTIONS.prototypeVersions);
		expect(groups).toHaveLength(2);
		expect(groups[0]?.planTitle).toBe('Offline downloads');
		expect(groups[0]?.versions).toHaveLength(2);
		expect(groups[1]?.planTitle).toBe('QA checklist');
	});

	test('formats build, prototype, tone, empty, and nearest-build copy', () => {
		expect(mapToneToDot('ok')).toBe('ok');
		expect(mapToneToDot('warn')).toBe('warn');
		expect(mapToneToDot('bad')).toBe('warn');
		expect(mapToneToDot('muted')).toBeUndefined();
		expect(emptyPickerMessage('env', 'BuildFlexity')).toBe('BuildFlexity has no running app yet.');
		expect(emptyPickerMessage('build', 'BuildFlexity')).toBe('BuildFlexity has no builds yet.');
		expect(emptyPickerMessage('proto', 'BuildFlexity')).toBe('BuildFlexity has no prototype yet.');
		expect(formatBuildTitle('2.15.1', 'today, 09:10')).toBe('2.15.1, today, 09:10');
		expect(formatBuildSubtitle('9f3c2ab', 'Faster sign-in')).toBe('9f3c2ab · Faster sign-in');
		expect(formatBuildSubtitle('61fe2b8', 'Old', 'No longer starts')).toBe('No longer starts');
		expect(formatPrototypeTitle('2', true)).toBe('Version 2, latest');
		expect(formatPrototypeTitle('1', false)).toBe('Version 1');
		expect(formatNearestBuildLabel('b:2.14.2')).toBe('Compare with 2.14.2');
	});
});

describe('VersionPicker rendering', () => {
	test('renders environments tab with Comparing pill and disabled soon row', () => {
		const html = render(VersionPicker, {
			props: {
				projectName: 'BuildFlexity',
				options: SAMPLE_OPTIONS,
				selectedKey: 'e:staging',
				activeTab: 'env',
				onPick: () => {},
				onClose: () => {}
			}
		}).body;
		expect(html).toContain('Compare with');
		expect(html).toContain('Close versions');
		expect(html).toContain('Environments');
		expect(html).toContain('Builds');
		expect(html).toContain('Prototype');
		expect(html).toContain('Staging');
		expect(html).toContain('Comparing');
		expect(html).toContain('Production');
		expect(html).toContain('Not live yet');
		expect(html).toContain('is-disabled');
	});
});

describe('VersionPicker builds and prototypes', () => {
	test('renders builds tab with deployed pill and unavailable fallback button', () => {
		const html = render(VersionPicker, {
			props: {
				projectName: 'BuildFlexity',
				options: SAMPLE_OPTIONS,
				selectedKey: 'e:staging',
				activeTab: 'build',
				onPick: () => {}
			}
		}).body;
		expect(html).toContain('2.15.1, today, 09:10');
		expect(html).toContain('9f3c2ab · Download big files in small groups');
		expect(html).toContain('Staging');
		expect(html).toContain('This old build no longer starts.');
		expect(html).toContain('data-nearest-key="b:2.14.2"');
		expect(html).toContain('Compare with 2.14.2');
	});

	test('renders grouped prototype versions and empty messages when lists are empty', () => {
		const protoHtml = render(VersionPicker, {
			props: {
				projectName: 'BuildFlexity',
				options: SAMPLE_OPTIONS,
				selectedKey: 'p:p1:2',
				activeTab: 'proto',
				onPick: () => {}
			}
		}).body;
		expect(protoHtml).toContain('Offline downloads');
		expect(protoHtml).toContain('QA checklist');
		expect(protoHtml).toContain('Version 2, latest');
		expect(protoHtml).toContain('Comparing');

		const emptyHtml = render(VersionPicker, {
			props: {
				projectName: 'Harbor',
				options: { environments: [], builds: [], prototypeVersions: [] },
				selectedKey: 'b:1.0.0',
				activeTab: 'build'
			}
		}).body;
		expect(emptyHtml).toContain('Harbor has no builds yet.');
	});
});
