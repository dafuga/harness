/**
 * Shared leaky-bucket bandwidth limiter across all concurrent sockets in one direction.
 * Parallel asset fetches compete for the same simulated cellular pipe.
 */
export class SharedBandwidthLimiter {
	private bytesPerSec: number;
	private nextAvailableMs = 0;

	constructor(bytesPerSec: number) {
		this.bytesPerSec = Math.max(0, bytesPerSec);
	}

	/** Update the active throughput cap in bytes per second. */
	setRate(bytesPerSec: number): void {
		this.bytesPerSec = Math.max(0, bytesPerSec);
		this.nextAvailableMs = 0;
	}

	/** Reserve pipe capacity for byteCount and return the delay in milliseconds. */
	scheduleDelayMs(byteCount: number, nowMs = Date.now()): number {
		if (this.bytesPerSec <= 0 || byteCount <= 0) return 0;
		const startMs = Math.max(nowMs, this.nextAvailableMs);
		const durationMs = (byteCount / this.bytesPerSec) * 1000;
		this.nextAvailableMs = startMs + durationMs;
		return Math.max(0, Math.ceil(this.nextAvailableMs - nowMs));
	}
}
