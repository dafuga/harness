import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import LabelOverlayToggle from '../../src/components/projects-sessions/hub-home/LabelOverlayToggle.svelte';
import {
	buildPartTappedMessage,
	parsePartTappedMessage
} from '../../src/components/projects-sessions/hub-home/previewOverlay';
import { formatPartLabelText } from '../../src/components/projects-sessions/hub-home/previewPlatform';

describe('LabelOverlayToggle', () => {
	test('renders off and on toggle states with accessible labels', () => {
		const off = render(LabelOverlayToggle, { props: { labelsOn: false } }).body;
		expect(off).toContain('data-part="LabelOverlayToggle"');
		expect(off).toContain('aria-label="Part labels"');
		expect(off).toContain('aria-pressed="false"');
		expect(off).toContain('Labels');
		expect(off).not.toMatch(/class="[^"]*\bon\b/);

		const on = render(LabelOverlayToggle, { props: { labelsOn: true } }).body;
		expect(on).toContain('aria-pressed="true"');
		expect(on).toMatch(/class="[^"]*\bon\b/);
	});

	test('formats part label pills with optional factory, count, and unavailable note', () => {
		expect(formatPartLabelText('NumberTile')).toBe('NumberTile');
		expect(formatPartLabelText('NumberTile', undefined, 4)).toBe('NumberTile ×4');
		expect(formatPartLabelText('TaskCard', 'TasksFactory', 12)).toBe('TaskCard · TasksFactory ×12');
		expect(formatPartLabelText('LoadMeter', 'MetricsFactory', 1, true)).toBe(
			'LoadMeter · MetricsFactory · not here'
		);
	});

	test('validates harness:part-tapped messages strictly', () => {
		const msg = buildPartTappedMessage({
			part: 'NumberTile',
			project: 'Harness',
			from: 'prototype',
			screen: 'phone',
			platform: 'ios',
			side: 'right'
		});
		expect(parsePartTappedMessage(msg)).toEqual(msg);
		expect(parsePartTappedMessage({ ...msg, v: 2 })).toBeNull();
		expect(parsePartTappedMessage({ ...msg, part: '../evil' })).toBeNull();
		expect(parsePartTappedMessage({ ...msg, project: '  ' })).toBeNull();
		expect(parsePartTappedMessage({ type: 'other', v: 1, part: 'X', project: 'H' })).toBeNull();
		expect(parsePartTappedMessage(null)).toBeNull();
	});
});
