// @harness-uid u_j2pmfrifyj
export type Exports = Record<string, unknown>;

export type Loader = (file: string) => Promise<Exports>;

export type Performed = { ok: true; value: unknown } | { ok: false; reason: string };
