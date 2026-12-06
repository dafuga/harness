export type ExecCallback = (error: unknown, stdout: string, stderr: string) => void;

export type ExecCall = [string, string[], { env: Record<string, string>; signal: AbortSignal }];
