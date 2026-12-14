import { describe, expect, test, vi } from 'vitest';
import {
	createPreviewFeedbackController,
	FEEDBACK_ENDPOINT,
	FEEDBACK_MAX_NOTE_CHARS,
	type FeedbackFetch
} from '../src/commands/development-tooling/factory-command/v11FeedbackGuard';

// Minimal valid PNG header + IHDR bytes encoded in base64
const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('v11 Feedback preview controller (endpoint, size limits, sample mode)', () => {
	test('sample mode validates input, answers locally, and sends nothing', async () => {
		const fetchStub = vi.fn<FeedbackFetch>(async () => ({ ok: true, status: 201 }));
		const ctrl = createPreviewFeedbackController({ mode: 'sample', fetchImpl: fetchStub });
		const res = await ctrl.submit({
			screenshot: VALID_PNG_DATA_URL,
			note: 'Button spacing looks tight on phone',
			path: '/preview/projects'
		});
		expect(res).toEqual({ ok: true, sent: false, mode: 'sample' });
		expect(fetchStub).not.toHaveBeenCalled();
	});

	test('live mode sends exact POST /api/feedback payload', async () => {
		const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
		const fetchStub: FeedbackFetch = async (path, init) => {
			calls.push({ path, body: JSON.parse(init.body) });
			return { ok: true, status: 201 };
		};
		const ctrl = createPreviewFeedbackController({ mode: 'live', fetchImpl: fetchStub });
		const res = await ctrl.submit({
			screenshot: VALID_PNG_DATA_URL,
			note: '  Card alignment check  ',
			path: '/preview/home'
		});
		expect(res).toEqual({ ok: true, sent: true, mode: 'live', status: 201 });
		expect(calls).toHaveLength(1);
		expect(calls[0]).toEqual({
			path: FEEDBACK_ENDPOINT,
			body: {
				screenshot: VALID_PNG_DATA_URL,
				note: 'Card alignment check',
				path: '/preview/home'
			}
		});
	});

	test('rejects oversized note, oversized screenshot, non-PNG data, and non-pathname routes', async () => {
		const fetchStub = vi.fn<FeedbackFetch>(async () => ({ ok: true, status: 201 }));
		const ctrl = createPreviewFeedbackController({
			mode: 'live',
			fetchImpl: fetchStub,
			maxScreenshotChars: 160
		});

		expect(
			await ctrl.submit({ screenshot: VALID_PNG_DATA_URL, note: 'x'.repeat(FEEDBACK_MAX_NOTE_CHARS + 1), path: '/preview/home' })
		).toMatchObject({ ok: false, sent: false, code: 'NOTE_TOO_LONG' });

		expect(
			await ctrl.submit({ screenshot: VALID_PNG_DATA_URL + 'AAAA'.repeat(20), note: 'ok', path: '/preview/home' })
		).toMatchObject({ ok: false, sent: false, code: 'INVALID_SCREENSHOT' });

		expect(
			await ctrl.submit({ screenshot: 'data:image/jpeg;base64,AAAA', note: 'ok', path: '/preview/home' })
		).toMatchObject({ ok: false, sent: false, code: 'INVALID_SCREENSHOT' });

		expect(
			await ctrl.submit({ screenshot: VALID_PNG_DATA_URL, note: 'ok', path: 'https://evil.example/preview' })
		).toMatchObject({ ok: false, sent: false, code: 'INVALID_PATH' });

		expect(fetchStub).not.toHaveBeenCalled();
	});
});
