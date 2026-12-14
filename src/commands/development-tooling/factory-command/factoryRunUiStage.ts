function failure(stage: string, reason: string) {
	return Object.assign(new Error('UI part verification ' + reason + ' at ' + stage), {
		code: 'PART_REVIEW_FAILED',
		stage
	});
}

/** Stage names are internal constants. Never copy browser, candidate or host text into receipts. */
export async function uiStage<T>(
	stage: string,
	work: () => Promise<T>,
	limit = 20_000,
	disposeLate?: (value: T) => Promise<void>
): Promise<T> {
	const start = performance.now();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let expired = false;
	const deadline = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			expired = true;
			reject(failure(stage, 'timed out'));
		}, limit);
	});
	const pending = Promise.resolve().then(work);
	try {
		const value = await Promise.race([pending, deadline]);
		// Native work can return after the deadline before the timer gets a turn.
		if (performance.now() - start >= limit) {
			expired = true;
			throw failure(stage, 'timed out');
		}
		return value;
	} catch (error) {
		if (expired && disposeLate) void pending.then(disposeLate).catch(() => {});
		const timeout = expired || (error instanceof Error && error.name === 'TimeoutError');
		if (!timeout && error instanceof Error && (error as { code?: string }).code === 'PART_REVIEW_FAILED') {
			throw error;
		}
		throw failure(stage, timeout ? 'timed out' : 'failed');
	} finally {
		clearTimeout(timer);
	}
}

/** Always attempt bounded teardown, even if a nested stage or its cleanup already failed. */
export async function withUiResource<T extends { close(): Promise<void> }, R>(
	name: 'browser' | 'context',
	open: () => Promise<T>,
	use: (resource: T) => Promise<R>
) {
	const close = (resource: T) => uiStage(name + '-close', () => resource.close(), 5_000);
	const stage = name === 'browser' ? 'browser-launch' : 'context-open';
	const resource = await uiStage(stage, open, 30_000, close);
	let result: R;
	try {
		result = await use(resource);
	} catch (error) {
		await close(resource).catch(() => {});
		throw error;
	}
	await close(resource);
	return result;
}
