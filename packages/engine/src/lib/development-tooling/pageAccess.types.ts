export type PageIdentity = { actor: string; owner: string; roles?: readonly string[] };
export type PageSession = PageIdentity & { platform: string };
