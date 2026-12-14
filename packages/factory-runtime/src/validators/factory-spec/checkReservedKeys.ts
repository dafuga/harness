// @harness-uid u_te3pytlrhb
import type { FactorySpecInput, FactoryValidationIssue } from './FactorySpec.types';
import { MILESTONE_2_RESERVED_KEYS } from './factorySpecSchema';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collectObjectReservedKeys(
	obj: Record<string, unknown>,
	prefix: string,
	issues: FactoryValidationIssue[]
): void {
	for (const key of Object.keys(obj)) {
		const feature = MILESTONE_2_RESERVED_KEYS[key];
		if (feature) {
			const path = prefix ? `${prefix}.${key}` : key;
			issues.push({
				rule: 'milestone-2-key',
				path,
				message: `Key "${key}" (${feature}) is reserved for Milestone 2 (see Wayfinder map #1235).`
			});
		}
	}
}

export function checkReservedKeys(input: FactorySpecInput): FactoryValidationIssue[] {
	if (!isRecord(input)) return [];
	const issues: FactoryValidationIssue[] = [];
	collectObjectReservedKeys(input, '', issues);
	if (Array.isArray(input.steps)) {
		for (let i = 0; i < input.steps.length; i += 1) {
			const step = input.steps[i];
			if (!isRecord(step)) continue;
			collectObjectReservedKeys(step, `steps[${i}]`, issues);
			if (isRecord(step.ai)) {
				collectObjectReservedKeys(step.ai, `steps[${i}].ai`, issues);
			}
		}
	}
	return issues;
}
