import type { Environment } from '../../../models/development-tooling/Environment.types';

/** Subscribe to Hub overview availability for the signed-in phone account. */
export function offerPageOverview(
	environment: Environment,
	onChange: (offered: boolean) => void
): () => void {
	const bridge = environment.bridge;
	let active = true;
	const read = bridge?.projectOverview;
	void read?.().then(
		() => {
			if (active) onChange(Boolean(bridge?.projectOverview));
		},
		() => {}
	);
	const off = bridge?.onCacheStatus?.(({ status }) => {
		if (status === 'denied') onChange(Boolean(bridge?.projectOverview));
	});
	return () => {
		active = false;
		off?.();
	};
}
