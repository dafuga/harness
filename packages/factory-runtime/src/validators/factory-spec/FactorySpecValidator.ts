// @harness-uid u_qaqk3qufur
import type { z } from 'zod';
import { checkReservedKeys } from './checkReservedKeys';
import { checkStepSemantics } from './checkStepSemantics';
import type {
	FactorySpecInput,
	FactoryValidationIssue,
	FactoryValidationResult
} from './FactorySpec.types';
import { factorySpecSchema } from './factorySpecSchema';

function classifyZodIssue(issue: z.core.$ZodIssue): string {
	const path = issue.path.map(String);
	if (path.includes('kind')) return 'unknown-step-kind';
	if (path.includes('ai')) return 'ai-step-config';
	if (path.includes('placement')) return 'invalid-placement';
	if (path.includes('failurePolicy')) return 'invalid-failure-policy';
	return 'schema';
}

function formatZodPath(path: PropertyKey[]): string {
	return path
		.map((part, index) => {
			if (typeof part === 'number') return `[${part}]`;
			const text = String(part);
			return index === 0 ? text : `.${text}`;
		})
		.join('');
}

function mapZodIssues(zodIssues: z.core.$ZodIssue[]): FactoryValidationIssue[] {
	return zodIssues.map((issue) => ({
		rule: classifyZodIssue(issue),
		path: formatZodPath(issue.path),
		message: issue.message
	}));
}

export class FactorySpecValidator {
	validate(input: FactorySpecInput): FactoryValidationResult {
		const reservedIssues = checkReservedKeys(input);
		if (reservedIssues.length > 0) {
			return {
				valid: false,
				errors: reservedIssues.map((issue) => issue.message),
				issues: reservedIssues
			};
		}
		const parsed = factorySpecSchema.safeParse(input);
		if (!parsed.success) {
			const issues = mapZodIssues(parsed.error.issues);
			return {
				valid: false,
				errors: issues.map((issue) => `${issue.path || 'root'}: ${issue.message}`),
				issues
			};
		}
		const semanticIssues = checkStepSemantics(parsed.data);
		if (semanticIssues.length > 0) {
			return {
				valid: false,
				errors: semanticIssues.map((issue) => issue.message),
				issues: semanticIssues
			};
		}
		return { valid: true, errors: [], issues: [], spec: parsed.data };
	}
}

export function validateFactorySpec(input: FactorySpecInput): FactoryValidationResult {
	return new FactorySpecValidator().validate(input);
}

export type {
	FactorySpec,
	FactorySpecInput,
	FactoryValidationIssue,
	FactoryValidationResult
} from './FactorySpec.types';
