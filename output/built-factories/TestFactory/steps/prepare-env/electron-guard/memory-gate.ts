// TestFactory step prepare-env, part electron-guard: the memory brake added to measured host memory.
import { hostMemory as measure } from '../../../../../../src/services/execution-runtimes/resource-queue-service/resource-monitor-service/host-resources-adapter/hostMemory';
import { memoryBrake } from './brake';

/** Host memory plus why no new heavy job may start now. */
export async function hostMemory(): ReturnType<typeof measure> {
	const memory = await measure();
	const brake = process.platform === 'win32' ? null : await memoryBrake();
	return brake ? { ...memory, heavyBrake: brake } : memory;
}
