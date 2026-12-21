import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import PlatformPicker from '../../src/components/projects-sessions/hub-home/PlatformPicker.svelte';
import type { PreviewPlatformOption } from '../../src/components/projects-sessions/hub-home/previewHeader.types';
import {
	computePlatformConsoleData,
	platformEffectiveScreenSize,
	platformFrameKind,
	platformUrlSlug
} from '../../src/components/projects-sessions/hub-home/previewPlatform';

const PLATFORMS: PreviewPlatformOption[] = [
	{ id: 'ios', name: 'iOS', status: 'Live', hasUi: true, builtPercent: 65 },
	{ id: 'macos', name: 'macOS', status: 'Live', hasUi: true, builtPercent: 63 },
	{ id: 'web', name: 'Web', status: 'Live', hasUi: true, builtPercent: 68 },
	{ id: 'worker', name: 'Cloudflare Worker', status: 'Live', hasUi: false, builtPercent: 44 },
	{ id: 'cli', name: 'Command line', status: 'Live', hasUi: false, builtPercent: 0 },
	{ id: 'android', name: 'Android', status: 'Not set up', hasUi: true, disabled: true }
];

describe('PlatformPicker helpers', () => {
	test('maps platforms to frame kinds, effective screen sizes, and url slugs', () => {
		expect(platformFrameKind(null)).toBe('none');
		expect(platformFrameKind('ios')).toBe('phone');
		expect(platformFrameKind('android')).toBe('phone');
		expect(platformFrameKind('macos')).toBe('macos');
		expect(platformFrameKind('web')).toBe('web');
		expect(platformFrameKind('worker')).toBe('console');
		expect(platformFrameKind('cli')).toBe('console');

		expect(platformEffectiveScreenSize('desktop', 'ios')).toBe('phone');
		expect(platformEffectiveScreenSize('phone', 'macos')).toBe('desktop');
		expect(platformEffectiveScreenSize('tablet', 'macos')).toBe('tablet');
		expect(platformEffectiveScreenSize('phone', 'web')).toBe('phone');

		expect(platformUrlSlug('Home')).toBe('home');
		expect(platformUrlSlug('QA checklist')).toBe('qa-checklist');
	});

	test('splits console parts into running and not-here groups', () => {
		const data = computePlatformConsoleData(
			{ id: 'cli', name: 'Command line' },
			[
				{ id: 'AgentsServerFactory', description: 'Agents', runsOn: ['worker', 'cli'] },
				{ id: 'NumberTile', description: 'Number tile', runsOn: ['ios', 'web', 'macos'] }
			],
			['POST /sync/starts/poll'],
			'HomePage'
		);
		expect(data.command).toBe('$ harness parts HomePage --on cli');
		expect(data.running.map((p) => p.id)).toEqual(['AgentsServerFactory']);
		expect(data.notHere.map((p) => p.id)).toEqual(['NumberTile']);
		expect(data.endpoints).toEqual(['POST /sync/starts/poll']);
	});
});

describe('PlatformPicker rendering', () => {
	test('hides itself when no platforms are provided', () => {
		const html = render(PlatformPicker, {
			props: { projectName: 'Harness Hub', platforms: [] }
		}).body;
		expect(html).not.toContain('data-part="PlatformPicker"');
	});

	test('renders trigger and open menu with platform percentages, disabled rows, and screen sizes', () => {
		const closed = render(PlatformPicker, {
			props: {
				projectName: 'Harness Hub',
				platforms: PLATFORMS,
				selectedPlatformId: 'ios',
				open: false
			}
		}).body;
		expect(closed).toContain('data-part="PlatformPicker"');
		expect(closed).toContain('aria-label="Platform: iOS"');
		expect(closed).toContain('aria-expanded="false"');
		expect(closed).not.toContain('From the Harness Hub Platforms page');

		const opened = render(PlatformPicker, {
			props: {
				projectName: 'Harness Hub',
				platforms: PLATFORMS,
				selectedPlatformId: 'ios',
				screenSize: 'desktop',
				open: true
			}
		}).body;
		for (const token of [
			'From the Harness Hub Platforms page',
			'All platforms',
			'The design',
			'65% built',
			'No screen · 44%',
			'No screen · 0%',
			'Not set up',
			'disabled',
			'Screen size, set by iOS',
			'Mobile',
			'390 wide',
			'Tablet',
			'820 wide',
			'Desktop',
			'1440 wide'
		]) {
			expect(opened).toContain(token);
		}
	});
});
