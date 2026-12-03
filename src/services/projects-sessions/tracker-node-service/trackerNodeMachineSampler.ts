// @harness-uid u_gvqtr5mdwv
import { TrackerMachineSamplerAdapter } from '../../../adapters/projects-sessions/TrackerMachineSamplerAdapter';
import { hostConcurrencyTelemetry } from '../../execution-runtimes/host-concurrency-service/hostConcurrencyTelemetry';
import type { TrackerNodeConfig } from './trackerNodeConfig.types';

export function trackerNodeMachineSampler(config: TrackerNodeConfig) {
	const tmux = configuredTmux(config);
	const sampler = new TrackerMachineSamplerAdapter(config.node, tmux);
	if (
		config.hostEffects?.mode !== 'active' ||
		!config.hostEffects.launch ||
		!('managed' in config.hostEffects.launch)
	)
		return sampler;
	return {
		async sample(at: number) {
			const sample = await sampler.sample(at);
			const concurrency = await hostConcurrencyTelemetry(sample);
			return concurrency ? { ...sample, concurrency } : sample;
		}
	};
}

/** The sampler labels agent sessions with their tmux names when it knows the executable. */
function configuredTmux(config: TrackerNodeConfig): string | undefined {
	const effects = config.hostEffects;
	if (effects?.mode !== 'active' || !effects.launch || !('managed' in effects.launch))
		return undefined;
	return effects.launch.managed.tmux;
}
