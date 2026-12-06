import type { vi } from 'vitest';

export type FakeSocket = {
	args: unknown[];
	terminate: ReturnType<typeof vi.fn>;
	on: ReturnType<typeof vi.fn>;
};
