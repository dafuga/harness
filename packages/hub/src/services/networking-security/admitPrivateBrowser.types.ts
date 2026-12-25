import type {
	DeviceConnectionService,
	DeviceCredentials,
	RemoteBrowserMethod
} from '../../../../remote/src/index';

/** One sealed connection to the computer that runs the browser. */
export interface PrivateBrowserPeer {
	request(method: RemoteBrowserMethod, input: Record<string, unknown>): Promise<unknown>;
	close(): void;
}

export interface PrivateBrowserHooks {
	/** The connection ended. Called once at most, and never after `signal` was aborted. */
	lost(): void;
	/** The six digits to type into the iPhone Vault, or undefined once they are no longer needed. */
	code(value?: string): void;
	/** Gives up the way in. A peer that was already returned ends with its own `close`. */
	signal: AbortSignal;
}

/** How this device reaches the computer. */
export interface PrivateBrowserWay {
	pair(): Promise<DeviceCredentials>;
	open(credentials: DeviceCredentials): DeviceConnectionService;
	/** Whether this device ever showed this computer's code to a person. */
	shown: { known(): Promise<boolean>; keep(): Promise<void> };
}
