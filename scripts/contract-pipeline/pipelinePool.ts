// @harness-uid u_h2cj5iwl23
/** Schedule a bounded number of sessions, with landed draft reviews ahead of waiting writers. */
export function pipelinePool(parallel: number) {
	const pending: Array<() => void> = [];
	const reviews: Array<() => void> = [];
	let active = 0;
	function start() {
		while (active < parallel && (reviews.length || pending.length)) {
			active++;
			(reviews.shift() ?? pending.shift())?.();
		}
	}
	return function schedule<T>(job: () => Promise<T>, review: boolean): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			const run = () => {
				void Promise.resolve()
					.then(job)
					.then(resolve, reject)
					.finally(() => {
						active--;
						start();
					});
			};
			(review ? reviews : pending).push(run);
			start();
		});
	};
}
export function pipelineBatches<T>(work: T[], parallel: number): T[][] {
	const size = work.length <= parallel * 2 ? 1 : Math.min(13, Math.ceil(work.length / parallel));
	return Array.from({ length: Math.ceil(work.length / size) }, (_, index) =>
		work.slice(index * size, (index + 1) * size)
	);
}

export function orderBatch<T extends { id: string }>(assigned: string[], results: T[]): T[] {
	const byId = new Map(results.map((entry) => [entry.id, entry]));
	if (results.length !== assigned.length || byId.size !== assigned.length)
		throw new Error('Batch must cover every assigned module exactly once.');
	return assigned.map((id) => {
		const result = byId.get(id);
		if (!result) throw new Error('Batch omits ' + id);
		return result;
	});
}
