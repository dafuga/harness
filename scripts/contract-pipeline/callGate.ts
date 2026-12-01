// @harness-uid u_h2cj5iwl23

/** At most `width` jobs at once; the rest wait their turn in order. */
export function callGate(width: number): <T>(job: () => Promise<T>) => Promise<T> {
	const limit = Math.max(1, width || 1);
	let running = 0;
	const queue: (() => void)[] = [];
	return async (job) => {
		if (running >= limit) await new Promise<void>((go) => queue.push(go));
		else running++;
		try {
			return await job();
		} finally {
			const next = queue.shift();
			if (next) next();
			else running--;
		}
	};
}
