import { describe, expect, test } from 'vitest';
import { createRedactedClone, extractSensitiveRects, SENSITIVE_SELECTOR } from '../../src/components/projects-sessions/feedbackCapturePage';

describe('FeedbackWidget capture redaction (password and hidden fields)', () => {
	test('strips filled password and hidden input values from redacted DOM clone', () => {
		const secretPassword = 'super-secret-password-98765';
		const secretHidden = 'hidden-csrf-token-abcdef';

		const passwordEl: any = {
			tagName: 'INPUT',
			type: 'password',
			value: secretPassword,
			attrs: { type: 'password', value: secretPassword },
			setAttribute(k: string, v: string) {
				this.attrs[k] = v;
			},
			getBoundingClientRect: () => ({ left: 10, top: 20, right: 210, bottom: 52, width: 200, height: 32 })
		};
		const hiddenEl: any = {
			tagName: 'INPUT',
			type: 'hidden',
			value: secretHidden,
			attrs: { type: 'hidden', value: secretHidden },
			setAttribute(k: string, v: string) {
				this.attrs[k] = v;
			},
			getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })
		};

		const fakeClone: any = {
			querySelectorAll(sel: string) {
				if (sel.includes('script')) return [];
				if (sel === SENSITIVE_SELECTOR) return [passwordEl, hiddenEl];
				return [];
			}
		};
		const fakeDoc: any = {
			body: { cloneNode: () => fakeClone },
			querySelectorAll(sel: string) {
				if (sel === SENSITIVE_SELECTOR) return [passwordEl, hiddenEl];
				return [];
			}
		};

		const clone = createRedactedClone(fakeDoc);
		expect(clone).not.toBeNull();
		expect(passwordEl.value).toBe('');
		expect(passwordEl.attrs.value).toBe('');
		expect(passwordEl.attrs['data-redacted']).toBe('true');
		expect(hiddenEl.value).toBe('');
		expect(hiddenEl.attrs.value).toBe('');
		expect(hiddenEl.attrs['data-redacted']).toBe('true');
		expect(JSON.stringify({ passwordEl, hiddenEl })).not.toContain(secretPassword);
		expect(JSON.stringify({ passwordEl, hiddenEl })).not.toContain(secretHidden);

		const rects = extractSensitiveRects(fakeDoc, 1440, 900);
		expect(rects).toEqual([{ x: 10, y: 20, width: 200, height: 32 }]);
	});
});
