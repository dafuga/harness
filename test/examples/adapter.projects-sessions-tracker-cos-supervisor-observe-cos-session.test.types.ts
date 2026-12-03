export type Reply = { code: number; stdout: string; stderr: string };

export type Case = { name: string; input: unknown } & ({ output: unknown } | { error: unknown });
