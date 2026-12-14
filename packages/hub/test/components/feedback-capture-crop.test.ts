import { describe, expect, test } from 'vitest';
import { capturePage, createRedactedClone } from '../../src/components/projects-sessions/feedbackCapturePage';
import { clampCropRect, cropScreenshot } from '../../src/components/projects-sessions/feedbackCropScreenshot';

describe('CapturePage and CropScreenshot modules', () => {
	test('capturePage returns null on failure without throwing', async () => {
		await expect(capturePage(undefined, undefined)).resolves.toBeNull();
	});

	test('createRedactedClone strips password/hidden values and ignored feedback nodes', () => {
		const hiddenInput = {
			tagName: 'INPUT',
			value: 'csrf-secret-999',
			attrs: new Map<string, string>([['type', 'hidden'], ['value', 'csrf-secret-999']]),
			setAttribute(k: string, v: string) { this.attrs.set(k, v); }
		};
		const passwordInput = {
			tagName: 'INPUT',
			value: 'hunter2',
			attrs: new Map<string, string>([['type', 'password'], ['value', 'hunter2']]),
			setAttribute(k: string, v: string) { this.attrs.set(k, v); }
		};
		let ignoredRemoved = false;
		const ignoredNode = { remove() { ignoredRemoved = true; } };
		const cloneRoot = {
			querySelectorAll(sel: string) {
				if (sel.includes('data-feedback-ignore')) return [ignoredNode];
				return [hiddenInput, passwordInput];
			}
		};
		const fakeDoc = {
			body: { cloneNode: () => cloneRoot }
		} as unknown as Document;

		const cloned = createRedactedClone(fakeDoc);
		expect(cloned).toBe(cloneRoot);
		expect(ignoredRemoved).toBe(true);
		expect(hiddenInput.value).toBe('');
		expect(hiddenInput.attrs.get('value')).toBe('');
		expect(passwordInput.value).toBe('');
		expect(passwordInput.attrs.get('value')).toBe('');
		expect(passwordInput.attrs.get('data-redacted')).toBe('true');
	});

	test('clampCropRect clamps out-of-bounds drag coordinates inside [0, 1]', () => {
		expect(clampCropRect({ x: -0.2, y: 0.1, width: 1.5, height: 1.2 })).toEqual({
			x: 0,
			y: 0.1,
			width: 1,
			height: 0.9
		});
		expect(clampCropRect({ x: 0.5, y: 0.5, width: 0, height: 0.2 })).toBeNull();
		expect(clampCropRect({ x: 1.1, y: 0.2, width: 0.3, height: 0.3 })).toBeNull();
	});

	test('cropScreenshot rejects non-PNG input cleanly', async () => {
		await expect(
			cropScreenshot('https://example.com/x.png', { x: 0.1, y: 0.1, width: 0.5, height: 0.5 })
		).rejects.toThrow(/invalid PNG/i);
	});
});
