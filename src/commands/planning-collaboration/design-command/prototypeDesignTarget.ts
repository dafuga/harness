import config from '../../../../harness.test-units.json' with { type: 'json' };

export function designTarget(
	part: string,
	overrides: Readonly<Record<string, number>> = config.designTargets
) {
	const target = Object.hasOwn(overrides, part) ? overrides[part] : 90;
	if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0 || target > 100)
		throw Error('Invalid design target for ' + part);
	return target;
}
