import type { PipeOptions, ShapingContext, StreamShapeDecision } from './gateInternal.types';

/** Decide latency, stall, drop, and hang behavior for a new stream/request. */
export function computeShapeDecision(ctx: ShapingContext): StreamShapeDecision {
	const { profile, random, stats } = ctx;
	if (profile.deadZone || (profile.hangChance > 0 && random() < profile.hangChance)) {
		stats.hung += 1;
		return { delayMs: 0, dropAfterBytes: null, hang: true };
	}
	let delayMs = profile.baseLatencyMs + Math.round(random() * profile.jitterMs);
	if (profile.stallChance > 0 && random() < profile.stallChance) {
		delayMs += profile.stallMs;
		stats.stalled += 1;
	}
	const shouldDrop = profile.dropChance > 0 && random() < profile.dropChance;
	const dropAfterBytes = shouldDrop ? profile.dropAfterBytes : null;
	if (delayMs > 0 || shouldDrop) stats.shaped += 1;
	return { delayMs, dropAfterBytes, hang: false };
}

/** Pipe bytes from source to target through the shared leaky-bucket limiter. */
export function pipeShapedSocket(opts: PipeOptions): void {
	let transferred = 0;
	const timers = new Set<ReturnType<typeof setTimeout>>();

	const clearAll = () => {
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
	};

	opts.source.on('data', (chunk: Buffer) => {
		transferred += chunk.length;
		if (opts.direction === 'down') opts.stats.bytesDown += chunk.length;
		else opts.stats.bytesUp += chunk.length;

		if (opts.dropAfterBytes !== null && transferred >= opts.dropAfterBytes) {
			opts.stats.dropped += 1;
			clearAll();
			opts.source.destroy();
			opts.target.destroy();
			return;
		}
		const waitMs = opts.limiter.scheduleDelayMs(chunk.length);
		if (waitMs <= 0) {
			if (!opts.target.destroyed) opts.target.write(chunk);
			return;
		}
		opts.source.pause();
		const timer = setTimeout(() => {
			timers.delete(timer);
			if (!opts.target.destroyed) opts.target.write(chunk);
			if (!opts.source.destroyed) opts.source.resume();
		}, waitMs);
		timers.add(timer);
	});

	opts.source.on('end', () => {
		if (!opts.target.destroyed) opts.target.end();
	});
	opts.source.on('close', clearAll);
	opts.source.on('error', () => {
		clearAll();
		opts.target.destroy();
	});
}
