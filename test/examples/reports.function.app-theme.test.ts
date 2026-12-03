import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	readAppTheme,
	saveAppTheme
} from '../../packages/reports/src/utils/shared-primitives/readAppTheme';

test('Reads light when the device chose light', () => {
	const storage = { getItem: vi.fn(() => 'light') };
	const theme = readAppTheme(storage);

	expect(theme).toBe('light');
	expect(storage.getItem).toHaveBeenCalledWith('harness.theme');
	recordExampleCases(
		{
			unitId: 'reports.function.app-theme',
			symbol: 'readAppTheme',
			state: 'reads-light-when-the-device-chose-light',
			evidence: 'examples-cases',
			file: 'reads-light-when-the-device-chose-light.json'
		},
		[
			{
				name: 'saved light choice',
				input: { storage: { getItem: 'light' }, key: 'harness.theme' },
				output: theme
			}
		]
	);
});

test('Defaults to dark without a saved choice', () => {
	const missingStorage = { getItem: vi.fn(() => null) };
	const missingTheme = readAppTheme(missingStorage);
	const unknownStorage = { getItem: vi.fn(() => 'blue') };
	const unknownTheme = readAppTheme(unknownStorage);

	expect(missingTheme).toBe('dark');
	expect(unknownTheme).toBe('dark');
	recordExampleCases(
		{
			unitId: 'reports.function.app-theme',
			symbol: 'readAppTheme',
			state: 'defaults-to-dark-without-a-saved-choice',
			evidence: 'examples-cases',
			file: 'defaults-to-dark-without-a-saved-choice.json'
		},
		[
			{
				name: 'missing and unrecognized saved choices',
				input: { values: [null, 'blue'], key: 'harness.theme' },
				output: [missingTheme, unknownTheme]
			}
		]
	);
});

test('Treats unreadable storage as dark', () => {
	const storage = {
		getItem: vi.fn(() => {
			throw new Error('denied');
		})
	};
	const theme = readAppTheme(storage);

	expect(() => readAppTheme(storage)).not.toThrow();
	expect(theme).toBe('dark');
	recordExampleCases(
		{
			unitId: 'reports.function.app-theme',
			symbol: 'readAppTheme',
			state: 'treats-unreadable-storage-as-dark',
			evidence: 'examples-cases',
			file: 'treats-unreadable-storage-as-dark.json'
		},
		[
			{
				name: 'storage access throws',
				input: { storage: 'throws denied', key: 'harness.theme' },
				output: theme
			}
		]
	);
});

test('Saves a choice and reports a failed save', () => {
	const savedStorage = { setItem: vi.fn() };
	const saved = saveAppTheme('light', savedStorage);
	const failingStorage = {
		setItem: vi.fn(() => {
			throw new Error('denied');
		})
	};
	const failed = saveAppTheme('light', failingStorage);

	expect(saved).toBe(true);
	expect(savedStorage.setItem).toHaveBeenCalledWith('harness.theme', 'light');
	expect(failed).toBe(false);
	recordExampleCases(
		{
			unitId: 'reports.function.app-theme',
			symbol: 'readAppTheme',
			state: 'saves-a-choice-and-reports-a-failed-save',
			evidence: 'examples-cases',
			file: 'saves-a-choice-and-reports-a-failed-save.json'
		},
		[
			{
				name: 'save succeeds and storage failure is reported',
				input: { theme: 'light', key: 'harness.theme', failure: 'throws denied' },
				output: [saved, failed]
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'reports.function.app-theme',
			symbol: 'saveAppTheme',
			state: 'saves-a-choice-and-reports-a-failed-save',
			evidence: 'examples-cases',
			file: 'saves-a-choice-and-reports-a-failed-save.json'
		},
		[
			{
				name: 'save succeeds and storage failure is reported',
				input: { theme: 'light', key: 'harness.theme', failure: 'throws denied' },
				output: [saved, failed]
			}
		]
	);
});
