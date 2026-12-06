// @harness-uid u_g7nw2e2y2d
import { XFeedError } from './XFeedError';

const unitMs: Record<string, number> = {
	s: 1000,
	m: 60 * 1000,
	h: 60 * 60 * 1000,
	d: 24 * 60 * 60 * 1000,
	w: 7 * 24 * 60 * 60 * 1000
};

const durationPattern = /^(\d+)([smhdw])$/iu;
const isoPattern = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/u;

/** Parses `--since <duration|ISO>` into a UTC cutoff timestamp in milliseconds. */
export function parseXFeedSince(value: string, now: Date): number {
	const trimmed = value.trim();
	const duration = durationPattern.exec(trimmed);
	if (duration) {
		const amount = Number(duration[1]);
		if (amount <= 0) throw new XFeedError('invalid-argument', `Invalid --since duration: ${value}`);
		return now.getTime() - amount * unitMs[duration[2].toLowerCase()];
	}
	if (isoPattern.test(trimmed)) {
		const parsed = Date.parse(trimmed);
		if (!Number.isNaN(parsed)) return parsed;
	}
	throw new XFeedError('invalid-argument', `Invalid --since value: ${value}`);
}

export function isValidXFeedSince(value: string): boolean {
	try {
		parseXFeedSince(value, new Date(0));
		return true;
	} catch {
		return false;
	}
}
