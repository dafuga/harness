export const FEEDBACK_ENDPOINT = '/api/feedback';
export const FEEDBACK_MAX_NOTE_CHARS = 2000;
export const FEEDBACK_MAX_PATH_CHARS = 512;
export const FEEDBACK_MAX_SCREENSHOT_CHARS = 2_000_000;

const PNG_PREFIX = 'data:image/png;base64,';
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PATHNAME_RE = /^\/(?!\/)[^\s?#]*$/;

export interface PreviewFeedbackInput {
	screenshot: string;
	note: string;
	path: string;
}

export interface PreviewFeedbackResult {
	ok: boolean;
	sent: boolean;
	mode: 'live' | 'sample';
	code?: 'INVALID_SCREENSHOT' | 'NOTE_TOO_LONG' | 'NOTE_EMPTY' | 'INVALID_PATH' | 'HTTP_ERROR';
	status?: number;
}

export type FeedbackFetch = (
	path: string,
	init: { method: 'POST'; credentials: 'include'; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number }>;

function isValidPngDataUrl(value: string, maxChars: number): boolean {
	if (!value || value.length > maxChars || !value.startsWith(PNG_PREFIX)) return false;
	const payload = value.slice(PNG_PREFIX.length);
	if (payload.length < 12 || payload.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) {
		return false;
	}
	try {
		const head = atob(payload.slice(0, 16));
		return head.length >= PNG_MAGIC.length && PNG_MAGIC.every((b, i) => head.charCodeAt(i) === b);
	} catch {
		return false;
	}
}

export function createPreviewFeedbackController(opts: {
	mode: 'live' | 'sample';
	fetchImpl: FeedbackFetch;
	maxScreenshotChars?: number;
}) {
	const maxScreenshotChars = opts.maxScreenshotChars ?? FEEDBACK_MAX_SCREENSHOT_CHARS;

	async function submit(input: PreviewFeedbackInput): Promise<PreviewFeedbackResult> {
		const note = input.note.trim();
		if (!note) return { ok: false, sent: false, mode: opts.mode, code: 'NOTE_EMPTY' };
		if (note.length > FEEDBACK_MAX_NOTE_CHARS) {
			return { ok: false, sent: false, mode: opts.mode, code: 'NOTE_TOO_LONG' };
		}
		if (!input.path || input.path.length > FEEDBACK_MAX_PATH_CHARS || !PATHNAME_RE.test(input.path)) {
			return { ok: false, sent: false, mode: opts.mode, code: 'INVALID_PATH' };
		}
		if (!isValidPngDataUrl(input.screenshot, maxScreenshotChars)) {
			return { ok: false, sent: false, mode: opts.mode, code: 'INVALID_SCREENSHOT' };
		}

		if (opts.mode === 'sample') {
			return { ok: true, sent: false, mode: 'sample' };
		}

		const res = await opts.fetchImpl(FEEDBACK_ENDPOINT, {
			method: 'POST',
			credentials: 'include',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ screenshot: input.screenshot, note, path: input.path })
		});
		if (!res.ok) {
			return { ok: false, sent: true, mode: 'live', code: 'HTTP_ERROR', status: res.status };
		}
		return { ok: true, sent: true, mode: 'live', status: res.status };
	}

	return { submit };
}
