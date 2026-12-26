export type PageIdentity = { actor: string; owner: string; roles?: readonly string[] };
export type PageSession = PageIdentity & { platform: string };

/** Bound by the host to one workspace and its current owner, never from a request. */
export type PageShares = {
	owner: string;
	has(page: string, recipient: string): Promise<boolean>;
	set(page: string, recipient: string, enabled: boolean): Promise<void>;
};
