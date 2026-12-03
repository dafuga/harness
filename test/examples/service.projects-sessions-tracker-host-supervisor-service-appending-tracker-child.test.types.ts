import type { EventEmitter } from 'node:events';
import type { vi } from 'vitest';

export type FakeChild = EventEmitter & { kill: ReturnType<typeof vi.fn> };
