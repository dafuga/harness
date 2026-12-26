import type {
	RemoteBrowserFrame,
	RemoteBrowserInputResult,
	RemoteBrowserStatus
} from '../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserView } from '../../src/services/execution-runtimes/PrivateBrowserStreamService.types';

/** Any answer of the stream, for reading what a test needs. */
export interface Answer extends Omit<RemoteBrowserStatus, 'lease'>, RemoteBrowserInputResult {
	status: RemoteBrowserStatus;
	lease: NonNullable<RemoteBrowserStatus['lease']>;
	frame: RemoteBrowserFrame;
}

export interface StreamFixtureOptions {
	reopens?: number;
	silenceMs?: number;
	held?: boolean;
	/** Who may watch, instead of the two synthetic phones. */
	approved?: (deviceId: string) => boolean;
	/** A real page instead of the synthetic one. */
	view?: PrivateBrowserView;
}
