// @harness-uid u_rw64iex44n
import type { ProviderRequestGate } from './ProviderRequestGate';

export interface CollectTaskOptions {
	gate?: ProviderRequestGate;
	closeGraceMs?: number;
}
