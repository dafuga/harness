import type { PageIO } from './pageViews';
import type { WorkspaceView } from './workspaceViews';

export type PageState = {
	local: Record<string, unknown>;
	form: Record<string, Record<string, unknown>>;
	data: Record<string, Record<string, unknown> | null>;
	status: Record<string, 'loading' | 'ready' | 'failed'>;
	page: { busy: boolean; failure: string };
};
/** Trusted host code. Reads are plain fields, calls are functions, start runs in the browser. */
export type PageModules = Record<string, object & { start?: () => void }>;
export type PageRunnerOptions = {
	page: string;
	plan: WorkspaceView;
	io: PageIO;
	modules: PageModules;
	state: PageState;
	navigate?: (page: string) => void;
};
