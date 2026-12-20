import type { NativeRecordingSession } from '../../src/services/verification-evidence/NativeVideoRecorderService.types';

export type Page = NativeRecordingSession['page'];
export type Scope = typeof globalThis & { __renderedFrames?: number };
