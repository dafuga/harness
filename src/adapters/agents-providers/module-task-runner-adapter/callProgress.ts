// @harness-uid u_rw64iex44n
import { z } from 'zod';

/** The fields of a line of `claude -p --output-format stream-json` that say how far a call is. */
const printed = z.object({
	type: z.string(),
	subtype: z.string().optional(),
	estimated_tokens: z.number().nonnegative().optional(),
	event: z
		.object({ type: z.string(), content_block: z.object({ type: z.string() }).optional() })
		.optional()
});

function printedLines(stdout: string) {
	return stdout.split('\n').flatMap((line) => {
		try {
			const read = printed.safeParse(JSON.parse(line));
			return read.success ? [read.data] : [];
		} catch {
			return [];
		}
	});
}

const retries = (count: number) =>
	count ? `, after ${count} ${count === 1 ? 'retry' : 'retries'} of its request` : '';

/**
 * Pure: how far a Claude call had got when it was stopped, read from what its CLI had printed:
 * nothing at all; nothing from the model yet, with the retries of its request; still thinking,
 * with the CLI's last count of thinking tokens; or its answer begun. A second or later model
 * request of the same call is named. On dcnuc3 a reviewer thinks about 205 tokens a second, so
 * the count against the time limit tells a long thought from a stream that stood still (#1363).
 */
export function callProgress(stdout: string): string {
	const lines = printedLines(stdout);
	if (!lines.length) return 'its CLI had printed nothing';
	const starts = lines.flatMap((line, at) => (line.event?.type === 'message_start' ? [at] : []));
	const retried = lines.filter((line) => line.subtype === 'api_retry').length;
	if (!starts.length) return `the model had sent nothing yet${retries(retried)}`;
	const latest = lines.slice(starts.at(-1));
	const counts = latest.filter((line) => line.subtype === 'thinking_tokens');
	const thought = counts.at(-1)?.estimated_tokens ?? 0;
	const answering = latest.some(({ event }) =>
		['tool_use', 'text'].includes(event?.content_block?.type ?? '')
	);
	const far = answering
		? `it had begun its answer after about ${thought} tokens of thought`
		: `it was still thinking, about ${thought} tokens in`;
	return starts.length > 1 ? `${far}, in its model request ${starts.length}` : far;
}

/**
 * Pure: the one line of a call stopped at its time limit. A Claude call adds how far it had got:
 * its stream is all that tells a slow answer from a stuck one. Antigravity prints no such
 * stream, so its line ends at the limit.
 */
export function pastCallLimit(
	call: { label: string; isAntigravity: boolean },
	limitMs: number | undefined,
	stdout: string
): string {
	const past = `${call.label} ran past the call limit (${Math.round((limitMs ?? 0) / 1000)} s)`;
	return call.isAntigravity ? `${past}.` : `${past}: ${callProgress(stdout)}.`;
}
