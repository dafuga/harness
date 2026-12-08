// @harness-uid u_kw7hf3onif

/** Infrastructure failures that retry at the same step without spending a part try. */
const infraPattern =
	/waiting for resources|memory pressure|cpu reserve|memory reserve|resource telemetry|cpu and memory reservations|resource queue|timed out|timeout|etimedout|aborterror|rate limit|\b429\b|\b529\b|quota|overloaded|capacity|sqlite_busy|database is locked|database table is locked|econnreset|econnrefused|enotfound|epipe|socket hang up|network error|connection reset|fetch failed|lost connection|worker idle|stalled/i;

/** Maximum free infrastructure retries at one step before falling through or blocking. */
export const maxInfraRetries = 2;

/**
 * Exact 15-min active wall overrun: unlike the 6-min quiet stall (`Task CLI timed out: it printed
 * nothing for too long.`), the worker actively spun until the wall timer and must not burn free retries.
 */
const activeWallTimeout = /^(?:worker failed:\s*)?Task CLI timed out\.$/i;

/** Pure: these words, a worker's error or its receipt row, are exactly that wall overrun. */
export const stoppedAtCallLimit = (words: string | undefined): boolean =>
	Boolean(words && activeWallTimeout.test(words.trim()));

/** Pure: true when the error is transient host, SQLite, quota or network infrastructure trouble. */
export function isInfraFailure(error: string | undefined): boolean {
	return Boolean(error && !stoppedAtCallLimit(error) && infraPattern.test(error));
}
