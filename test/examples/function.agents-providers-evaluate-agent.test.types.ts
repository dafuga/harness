export type Result = { code: number; stdout: string; stderr: string };

export type Fake = (directory: string, command: string[], options: unknown) => Promise<Result>;
