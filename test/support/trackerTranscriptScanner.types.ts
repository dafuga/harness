import type { withTranscriptScanner } from './trackerTranscriptScanner';

export type TranscriptScanner = Parameters<Parameters<typeof withTranscriptScanner>[0]>[0];
