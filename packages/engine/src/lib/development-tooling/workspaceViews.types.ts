import type { Condition, PageValue } from './pageValues.types';

/** A layout node whose inputs may be computed values. `View` is the subset with plain paths. */
export type PageNode = {
	component: string;
	props?: Record<string, PageValue>;
	slots?: Record<string, PageNode[]>;
	when?: Condition;
	each?: { from: string; key: string; group?: string; as?: string };
};
/** What a registered code module offers to pages. `needs` are grants the page must hold. */
export type PageModule = {
	about: string;
	reads: string[];
	calls: string[];
	needs: string[];
};
export type WorkspaceRules = {
	grants: { read: readonly string[]; queries: readonly string[]; write: readonly string[] };
	operations: Record<string, { method: string; path: string; query: string[] }>;
	modules: Record<string, PageModule>;
	pages: readonly string[];
};
