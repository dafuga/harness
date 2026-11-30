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
