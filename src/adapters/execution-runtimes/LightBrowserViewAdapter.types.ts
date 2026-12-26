import type { Duplex } from 'node:stream';

export interface LightBrowserViewConfig {
	/** Opens one private connection to the driver's socket inside the container. */
	connect(): Duplex;
	/** How long the driver may take for one answer. */
	timeoutMs?: number;
}

/** The driver's whole list of requests. There is no way to send a browser command of one's own. */
export type LightBrowserAsk =
	| 'frame'
	| 'status'
	| 'size'
	| 'input'
	| 'card-form'
	| 'clear-card-fields';
