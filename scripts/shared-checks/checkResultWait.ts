// @harness-uid u_sbz3zzk4fx
/**
 * A waiting client polls the queue for hours, so one transient disk read error must not end its
 * landing. Skips SQLite I/O errors until they have lasted the limit; any other error throws at once.
 */
export function tolerateReadErrors(limitMs = 60_000, now: () => number = Date.now) {
	let failingSince: number | undefined;
	return <T>(read: () => T): T | undefined => {
		try {
			const value = read();
			failingSince = undefined;
			return value;
		} catch (error) {
			if (!isReadError(error)) throw error;
			failingSince ??= now();
			if (now() - failingSince >= limitMs) throw error;
			return undefined;
		}
	};
}

function isReadError(error: unknown): boolean {
	return (
		error instanceof Error &&
		'code' in error &&
		typeof error.code === 'string' &&
		error.code.startsWith('SQLITE_IOERR')
	);
}
