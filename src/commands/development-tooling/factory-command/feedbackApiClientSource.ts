// @harness-uid u_kw7hf3onif
import { dirname, join, relative, resolve, sep } from 'node:path';

export const FEEDBACK_CLIENT_PATH = 'packages/hub/src/components/projects-sessions/feedbackClient.ts';
export const FEEDBACK_STEP_REL_PATH =
	'output/built-factories/SubmitFeedback/steps/submit-feedback/submit-feedback.ts';

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

function feedbackClientTypes(): string {
	return `export const FEEDBACK_PATH = '/api/feedback' as const;
export const DEFAULT_FEEDBACK_NOTE = 'Screenshot feedback';
export const FEEDBACK_MAX_NOTE_CHARS = 2000;
export const FEEDBACK_MAX_PATH_CHARS = 512;

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const PNG_BASE64_MAGIC = /^iVBORw0KGg[o-r]/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const PATHNAME_PATTERN = /^\\/(?!\\/)[^\\s?#]*$/;
const CONTROL_CHARS = /[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/g;

export interface SubmitFeedbackInput {
	screenshot: string;
	note?: string;
	path: string;
}

export interface FeedbackRequestBody {
	screenshot: string;
	note: string;
	path: string;
}

export interface FeedbackAttachmentSummary {
	id: string;
	kind: 'doc';
	title: string;
	bytes: number;
}

export interface FeedbackReceipt {
	ok: true;
	id: string;
	status: 'created' | 'queued';
	attachment: FeedbackAttachmentSummary;
}`;
}

function feedbackClientValidators(): string {
	return `function fail(code: string, message: string): never {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	throw error;
}

function validateScreenshot(value: string): string {
	if (typeof value !== 'string' || !value.startsWith(PNG_DATA_URL_PREFIX)) {
		fail('INVALID_SCREENSHOT', 'screenshot must be a PNG data URL');
	}
	const payload = value.slice(PNG_DATA_URL_PREFIX.length);
	if (
		payload.length < 12 ||
		payload.length % 4 !== 0 ||
		!BASE64_PATTERN.test(payload) ||
		!PNG_BASE64_MAGIC.test(payload)
	) {
		fail('INVALID_SCREENSHOT', 'screenshot must contain valid base64 PNG data');
	}
	return value;
}

function normalizeNote(value: string | undefined): string {
	if (value !== undefined && typeof value !== 'string') {
		fail('INVALID_NOTE', 'note must be a string');
	}
	const cleaned = (value ?? '').replace(CONTROL_CHARS, '').trim();
	const note = cleaned.length > 0 ? cleaned : DEFAULT_FEEDBACK_NOTE;
	if (note.length > FEEDBACK_MAX_NOTE_CHARS) {
		fail('INVALID_NOTE', 'note exceeds 2000 characters');
	}
	return note;
}

function validatePath(value: string): string {
	if (
		typeof value !== 'string' ||
		value.length < 1 ||
		value.length > FEEDBACK_MAX_PATH_CHARS ||
		!PATHNAME_PATTERN.test(value)
	) {
		fail('INVALID_PATH', 'path must be a pathname starting with / without query or hash');
	}
	return value;
}`;
}

function feedbackClientSender(): string {
	return `function verifiedBody(raw: unknown): FeedbackRequestBody {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		fail('INVALID_STEP_OUTPUT', 'SubmitFeedback step returned invalid output');
	}
	const req = (raw as Record<string, unknown>).request;
	if (!req || typeof req !== 'object' || Array.isArray(req)) {
		fail('INVALID_STEP_OUTPUT', 'SubmitFeedback step did not return a request object');
	}
	const rec = req as Record<string, unknown>;
	if (rec.method !== 'POST' || rec.path !== FEEDBACK_PATH) {
		fail('INVALID_STEP_OUTPUT', 'SubmitFeedback step must return POST /api/feedback');
	}
	const body = rec.body;
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		fail('INVALID_STEP_OUTPUT', 'SubmitFeedback step did not return a request body');
	}
	const b = body as Record<string, unknown>;
	if (
		typeof b.screenshot !== 'string' ||
		typeof b.note !== 'string' ||
		typeof b.path !== 'string'
	) {
		fail('INVALID_STEP_OUTPUT', 'SubmitFeedback step body must contain string screenshot, note, and path');
	}
	return { screenshot: b.screenshot, note: b.note, path: b.path };
}

export async function submitFeedback(
	api: BrowserApi,
	input: SubmitFeedbackInput
): Promise<FeedbackReceipt> {
	const prepared: FeedbackRequestBody = {
		screenshot: validateScreenshot(input.screenshot),
		note: normalizeNote(input.note),
		path: validatePath(input.path)
	};
	const stepResult = await executeSubmitFeedback(prepared as unknown as Record<string, unknown>);
	const body: FeedbackRequestBody = verifiedBody(stepResult);
	return api.send<FeedbackReceipt>('POST', '/api/feedback', body);
}`;
}

export function feedbackApiClientSource(root: string): string {
	const from = resolve(root, FEEDBACK_CLIENT_PATH);
	const browserApi = relativeImport(from, resolve(root, 'packages/hub/src/utils/browserApi'));
	const stepModule = relativeImport(from, join(root, FEEDBACK_STEP_REL_PATH)).replace(/\.ts$/, '');
	return [
		`import type { BrowserApi } from '${browserApi}';`,
		`import { executeSubmitFeedback } from '${stepModule}';`,
		feedbackClientTypes(),
		feedbackClientValidators(),
		feedbackClientSender()
	].join('\n\n');
}
