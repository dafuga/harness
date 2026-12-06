// @harness-uid u_uj66nraogk
import type { GitAdapter } from '../src/adapters/git-source-history/GitAdapter';
import type { Assignment } from './module-relay/protocol.types';

export interface RemoteRelay {
	command(argv: string[]): Promise<string>;
	put(from: string, to: string): Promise<void>;
	get(from: string, to: string): Promise<void>;
}

export interface RelayTarget {
	git: GitAdapter;
	assignment: Assignment;
	remoteRoot: string;
	remoteScript: string;
}
