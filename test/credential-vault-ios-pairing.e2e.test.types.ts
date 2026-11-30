export interface PairedPhone {
	id: string;
	signingKey: string;
}

/** The few exports the proof calls on the reviewed credential-broker release. */
export interface PairingRelease {
	config: { parseConfig(input: object): object };
	server: { start(config: object, warn: () => void): Promise<{ close(): Promise<void> }> };
	client: {
		pair(
			socket: string,
			origin: string,
			user: {
				show(qr: object): void;
				save(origin: string, bundle: { deviceId: string; signingKey: string }): void;
			},
			signal: AbortSignal
		): Promise<void>;
	};
	wire: { encodePairQr(qr: object): string };
}
