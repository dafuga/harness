// @harness-uid u_nslobly2cq
import type { PluginListenerHandle } from '@capacitor/core';
import type { DictationEvent } from '$reports/components/shared-primitives/dictation/dictation.types';

type Input = { session: string; language: string };
export type IosDictationPlugin = {
	start(input: Input): Promise<void>;
	stop(input: Input): Promise<void>;
	cancel(input: Input): Promise<void>;
	addListener(
		event: 'speech',
		listener: (event: DictationEvent & { session: string }) => void
	): Promise<PluginListenerHandle>;
};
