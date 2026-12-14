import { z } from 'zod';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import { trackerAttachmentLimits } from '../../../../../../src/utils/projects-sessions/trackerAttachmentLimits';
import type { FeedbackInput } from './feedbackInput.types';

export const FEEDBACK_PATH = '/api/feedback';
export const FEEDBACK_MAX_NOTE_CHARS = 2000;
export const FEEDBACK_MAX_PATH_CHARS = 512;
export const FEEDBACK_MAX_SCREENSHOT_CHARS = trackerAttachmentLimits.imageChars;
export const FEEDBACK_MAX_BODY_BYTES = 8192 + FEEDBACK_MAX_SCREENSHOT_CHARS;

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PATHNAME_PATTERN = /^\/(?!\/)[^\s?#]*$/;

function hasPngSignature(base64Payload: string): boolean {
	try {
		const decoded = atob(base64Payload.slice(0, 16));
		if (decoded.length < PNG_SIGNATURE.length) return false;
		return PNG_SIGNATURE.every((byte, index) => decoded.charCodeAt(index) === byte);
	} catch {
		return false;
	}
}

function isValidBase64Length(base64Payload: string): boolean {
	return (
		base64Payload.length >= 12 &&
		base64Payload.length % 4 === 0 &&
		BASE64_PATTERN.test(base64Payload)
	);
}

/** True when `value` is a bounded PNG data URL with valid base64 and PNG magic bytes. */
export function isValidPngDataUrl(value: string): boolean {
	if (value.length > FEEDBACK_MAX_SCREENSHOT_CHARS) return false;
	if (!value.startsWith(PNG_DATA_URL_PREFIX)) return false;
	const payload = value.slice(PNG_DATA_URL_PREFIX.length);
	if (!isValidBase64Length(payload)) return false;
	return hasPngSignature(payload);
}

/** True when `value` is a clean pathname only (starts with `/`, no scheme, host, query, or hash). */
export function isPathnameOnly(value: string): boolean {
	return (
		value.length >= 1 && value.length <= FEEDBACK_MAX_PATH_CHARS && PATHNAME_PATTERN.test(value)
	);
}

const feedbackSchema = z
	.object({
		screenshot: z.string().max(FEEDBACK_MAX_SCREENSHOT_CHARS).refine(isValidPngDataUrl),
		note: z
			.string()
			.max(FEEDBACK_MAX_NOTE_CHARS * 2)
			.transform((value) => sanitizeText(value).trim())
			.refine((value) => value.length >= 1 && value.length <= FEEDBACK_MAX_NOTE_CHARS),
		path: z.string().min(1).max(FEEDBACK_MAX_PATH_CHARS).refine(isPathnameOnly)
	})
	.strict();

export function parseFeedbackInput(raw: unknown): FeedbackInput {
	return feedbackSchema.parse(raw);
}
