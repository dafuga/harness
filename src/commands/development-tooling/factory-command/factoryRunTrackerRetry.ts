import { execFileSync } from 'node:child_process';

const delays = [1000, 2000, 4000, 8000, 15000, 20000, 30000, 40000];

function transient(error: unknown) {
	if (!error || typeof error !== 'object') return false;
	const { stderr, code } = error as { stderr?: unknown; code?: unknown };
	return /native service unavailable|service unavailable|check the configured supervisor|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed out|timeout|socket hang up|temporarily unavailable/i.test(
		String(code ?? '') + ' ' + String(stderr ?? '')
	);
}

/** Retry only reads. A timed out write may already have reached Tracker. */
export async function readTrackerWithRetry(root: string, verb: 'review' | 'show', item: string) {
	for (let attempt = 0; ; attempt++) {
		try {
			const content = execFileSync('tracker', [verb, item], {
				cwd: root,
				timeout: 60_000,
				encoding: 'utf8',
				stdio: 'pipe'
			}).trim();
			return { content };
		} catch (error) {
			if (!transient(error)) throw error;
			if (attempt === delays.length)
				throw Object.assign(new Error('Tracker unavailable after retries.'), {
					code: 'TRACKER_UNAVAILABLE'
				});
			await new Promise<void>((resolve) => setTimeout(resolve, delays[attempt]));
		}
	}
}
