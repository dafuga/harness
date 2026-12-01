// @harness-uid u_h2cj5iwl23
/** Run a job per item with at most `width` in flight, keeping results in item order. */
export async function runLimited<T, R>(
	items: T[],
	width: number,
	job: (item: T, index: number) => Promise<R>
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const lane = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await job(items[index], index);
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, lane));
	return results;
}
