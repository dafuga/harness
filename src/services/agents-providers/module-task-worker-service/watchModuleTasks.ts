// @harness-uid u_b4uzqkb2i6
import { setTimeout } from 'node:timers/promises';

/** Poll for new work while admitted tasks wait on their providers or the local check queue. */
export async function watchModuleTasks(once: () => Promise<void>, controller: AbortController) {
	const active = new Set<Promise<void>>();
	let failure: unknown;
	while (!controller.signal.aborted) {
		const job = once()
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				failure = error;
				controller.abort(error);
			})
			.finally(() => active.delete(job));
		active.add(job);
		await setTimeout(5000, undefined, { signal: controller.signal }).catch(() => {});
	}
	await Promise.all(active);
	if (failure) throw failure;
}
