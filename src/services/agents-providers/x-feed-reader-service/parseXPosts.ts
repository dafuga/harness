// @harness-uid u_eywzkjmlef
import { z } from 'zod';
import type { UntrustedValue } from '../../../core/agents-providers/projectAssistant.types';
import type { XPost, XPostCount } from '../../../core/agents-providers/xDigest.types';

const isoTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u;

const raw = z.array(
	z.object({
		id: z.string(),
		author: z.string(),
		name: z.string(),
		time: z.string().optional(),
		text: z.string(),
		counts: z.string()
	})
);

/** Page content is untrusted: anything without a well-formed post address (ads) is dropped. */
export function parseXPosts(value: UntrustedValue): XPost[] {
	const parsed = raw.safeParse(value);
	if (!parsed.success) return [];
	return parsed.data
		.filter((post) => /^\d{1,25}$/u.test(post.id) && /^[A-Za-z0-9_]{1,15}$/u.test(post.author))
		.map(({ counts, time, ...post }) => ({
			...post,
			time: normalizeTime(time),
			link: `https://x.com/${post.author}/status/${post.id}`,
			counts: {
				likes: count(counts, 'likes?'),
				reposts: count(counts, 'reposts?'),
				replies: count(counts, 'repl(?:y|ies)')
			}
		}));
}

function normalizeTime(value: string | undefined): string {
	const trimmed = value?.trim() ?? '';
	if (!isoTimestamp.test(trimmed)) return 'not recorded';
	const ms = Date.parse(trimmed);
	return Number.isNaN(ms) ? 'not recorded' : new Date(ms).toISOString();
}

/** Reads one figure from X's label, never fabricating 0 when the label is absent. */
function count(label: string, noun: string): XPostCount {
	const found = new RegExp(`([\\d,]+) ${noun}\\b`, 'iu').exec(label);
	return found ? Number(found[1].replaceAll(',', '')) : 'not recorded';
}
