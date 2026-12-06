import type { MockInstance } from 'vitest';

export type Fixture = {
	verify: (assertion: string) => Promise<number | undefined>;
	token: (overrides?: Record<string, unknown>, key?: CryptoKey) => Promise<string>;
	fetch: MockInstance<typeof fetch>;
	issued: number;
	expire: number;
};
