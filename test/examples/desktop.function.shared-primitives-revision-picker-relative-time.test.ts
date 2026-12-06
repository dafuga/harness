import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { relativeTime } from '../../packages/desktop/src/components/shared-primitives/revision-picker/relativeTime';

const now = Date.UTC(2025, 0, 15, 12);
const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

test('Reports Unknown for missing or invalid instants', () => {
	const values = [undefined, null, 'invalid'] as const;
	const cases = values.map((instant) => {
		const output = relativeTime(instant, now);
		expect(output).toBe('Unknown');
		return {
			name: `${instant === undefined ? 'missing' : String(instant)} instant returns Unknown`,
			input: { instant: instant === undefined ? { kind: 'undefined' } : instant, now },
			output
		};
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.shared-primitives-revision-picker-relative-time',
			symbol: 'relativeTime',
			state: 'reports-unknown-for-missing-or-invalid-instants',
			evidence: 'examples-cases',
			file: 'reports-unknown-for-missing-or-invalid-instants.json'
		},
		cases
	);
});

test('Formats seconds and minutes around the supplied clock', () => {
	const examples = [
		{
			label: '12 seconds ago',
			instant: new Date(now - 12_000).toISOString(),
			offset: -12,
			unit: 'second' as const
		},
		{
			label: 'in 5 minutes',
			instant: new Date(now + 5 * 60_000).toISOString(),
			offset: 5,
			unit: 'minute' as const
		}
	];
	const cases = examples.map(({ label, instant, offset, unit }) => {
		const output = relativeTime(instant, now);
		expect(output).toBe(formatter.format(offset, unit));
		return { name: label, input: { instant, now }, output };
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.shared-primitives-revision-picker-relative-time',
			symbol: 'relativeTime',
			state: 'formats-seconds-and-minutes-around-the-supplied-clock',
			evidence: 'examples-cases',
			file: 'formats-seconds-and-minutes-around-the-supplied-clock.json'
		},
		cases
	);
});

test('Switches unit at exact boundaries', () => {
	const boundaries = [
		{ label: 'hour', size: 3_600_000 },
		{ label: 'day', size: 86_400_000 },
		{ label: 'week', size: 604_800_000 },
		{ label: 'month', size: 2_592_000_000 }
	] as const;
	const cases = boundaries.map(({ label, size }) => {
		const instant = new Date(now + size).toISOString();
		const output = relativeTime(instant, now);
		expect(output).toBe(formatter.format(1, label));
		return { name: `exactly one ${label} ahead`, input: { instant, now }, output };
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.shared-primitives-revision-picker-relative-time',
			symbol: 'relativeTime',
			state: 'switches-unit-at-exact-boundaries',
			evidence: 'examples-cases',
			file: 'switches-unit-at-exact-boundaries.json'
		},
		cases
	);
});

test('Rounds the first fitting unit', () => {
	const examples = [
		{ label: 'negative 90 seconds rounds to negative 1 minute', offset: -90, expected: -1 },
		{ label: 'positive 90 seconds rounds to positive 2 minutes', offset: 90, expected: 2 }
	];
	const cases = examples.map(({ label, offset, expected }) => {
		const instant = new Date(now + offset * 1000).toISOString();
		const output = relativeTime(instant, now);
		expect(output).toBe(formatter.format(expected, 'minute'));
		return { name: label, input: { instant, now }, output };
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.shared-primitives-revision-picker-relative-time',
			symbol: 'relativeTime',
			state: 'rounds-the-first-fitting-unit',
			evidence: 'examples-cases',
			file: 'rounds-the-first-fitting-unit.json'
		},
		cases
	);
});
