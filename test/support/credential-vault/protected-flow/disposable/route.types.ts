export type Proof = string | ((path: string, body: string, header: unknown) => Promise<unknown>);
