// @harness-uid u_xxjw7sfoen
import type { Snippet } from 'svelte';
import type { Workspace } from '../../lib/stores/projects-sessions/workspace.svelte';

export interface DesktopHomeProps {
	workspace: Workspace;
	accountName?: string;
	signOut: () => void;
	/** Linked devices on the Mac; the connection to the computer on the iPhone. */
	phone?: Snippet;
	needsOnly?: boolean;
	surface?: 'mac' | 'phone';
	/** A paired phone offers the Project Overview only once its account may read it. */
	overview?: boolean;
	/** The iPhone's saved inbox, shown while its computer does not answer. */
	unread?: Snippet;
}

/** How far the read of this computer's Home has come, and which app shows it. */
export interface DesktopHomeReading {
	settled: boolean;
	now: number;
	surface?: 'mac' | 'phone';
}
