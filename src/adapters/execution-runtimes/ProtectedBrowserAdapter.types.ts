// @harness-uid u_xpkmgz5o54
import type { PrivateBrowserKind } from '../../services/execution-runtimes/PrivateBrowserSwitchService.types';

export interface ProtectedBrowserConfig {
	/** The saved profile this browser opens, for example `google-slack`. */
	profile: string;
	/** The image built from the `protected-chrome` target. */
	image: string;
	/** The dedicated engine's Unix socket, owned by the executor. */
	socket: string;
	/** A Docker config directory holding no credentials. */
	dockerConfig: string;
	/** Absolute path of the browser's seccomp profile. */
	seccomp: string;
	/** The broker origin the phone is enrolled with. */
	broker: string;
	/** Which browser opens first. Without it the image opens the light one. */
	browser?: PrivateBrowserKind;
	/** Tests run with no network at all. */
	network?: 'none';
}
