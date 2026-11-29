// @harness-uid u_22hfjtx5qp
import { z } from 'zod';
import {
	cosTranscriptLimit,
	cosTranscriptTextLimit,
	sanitizeCosTranscriptText
} from '../../../../../../src/utils/projects-sessions/cosTranscript';

const entry = z.object({
	id: z.string().regex(/^(?:reset-)?[a-f0-9-]{36}$/i),
	at: z.string().datetime(),
	kind: z.enum(['daniel', 'assistant', 'system', 'reset']),
	text: z.string().max(cosTranscriptTextLimit).transform(sanitizeCosTranscriptText),
	messageId: z
		.string()
		.regex(/^[0-9a-z]{10}-[0-9a-f]{8}$/)
		.optional()
});

const transcript = z.object({
	connected: z.boolean(),
	entries: z.array(entry).max(cosTranscriptLimit)
});

/** Validate the text projection received from an approved device connection. */
export function parseHomeCosTranscript(value: unknown) {
	const result = transcript.safeParse(value);
	if (!result.success) return undefined;
	const unique = new Map(result.data.entries.map((row) => [row.id, row]));
	return { connected: result.data.connected, entries: [...unique.values()] };
}
