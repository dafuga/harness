import { uiProps } from './factoryUiProps';
import { matchesFieldType } from './factoryRunUiFixtureMount';
import type { UiWiringPlan } from './uiWiringSource.types';

function valueTypeName(value: unknown): string {
	if (value === null) return 'null';
	if (Array.isArray(value)) return 'array';
	return typeof value;
}

function checkConcretePropTypes(fields: ReturnType<typeof uiProps>, path: string, issues: string[]): void {
	const compName = (path.split('/').pop() ?? path).replace(/\.svelte$/i, '');
	for (const field of fields) {
		const hasForbiddenAny = /\bany\b/.test(field.type);
		const hasForbiddenUnknown = /\bunknown\b/.test(field.type) && !field.type.includes('=>');
		if (hasForbiddenAny || hasForbiddenUnknown) {
			issues.push(
				`Unsupported or ambiguous Svelte prop contract: ${path} prop "${field.name}": ${field.type} is not allowed; declare concrete field types (no any/unknown) or import ${compName}Props from './${compName}.types'`
			);
		}
	}
}

function checkFallbackNullProp(
	source: string,
	stateName: string,
	propName: string,
	usesImportedPropsType: boolean,
	issues: string[]
): void {
	const objDefault = new RegExp(`\\b${propName}\\s*=\\s*\\{\\s*\\}`).test(source);
	const hasNullDefault = new RegExp(`\\b${propName}\\s*=\\s*null\\b`).test(source);
	if (objDefault) {
		issues.push(
			`Visual fixture prop type mismatch (state="${stateName}", prop="${propName}", expected="non-null object", received="null"); type ${propName} as "| null" and default ${propName} = null`
		);
	} else if (usesImportedPropsType && !hasNullDefault) {
		issues.push(
			`Visual fixture prop type mismatch (state="${stateName}", prop="${propName}", expected="imported non-nullable Props type", received="null"); declare an inline $props() type with "${propName}?: ... | null" instead of importing a fixed non-nullable .types interface`
		);
	}
}

export function checkDeclaredFixtureProps(
	declaredProps: ReadonlySet<string>,
	path: string,
	plan: UiWiringPlan,
	issues: string[]
): void {
	const reported = new Set<string>();
	for (const st of plan.states ?? []) {
		if ('notApplicable' in st || !st.fixtureProps) continue;
		const stateProps = st.fixtureProps[path];
		if (!stateProps || typeof stateProps !== 'object') continue;
		for (const propName of Object.keys(stateProps)) {
			if (declaredProps.has(propName) || reported.has(propName)) continue;
			reported.add(propName);
			issues.push(
				`Undeclared visual fixture prop "${propName}" (state="${st.name}"); declare "${propName}" in $props() or remove it from the plan's fixtureProps`
			);
		}
	}
}

export function checkStateFixturePropTypes(source: string, path: string, plan: UiWiringPlan, issues: string[]) {
	if (!path.includes('/pages/')) return;
	const usesImportedPropsType = /import\s+type\s+\{[^}]*Props\b[^}]*\}\s+from\s+['"]\.\/[\w.-]+\.types(?:\.ts)?['"]/.test(source);
	let fields: ReturnType<typeof uiProps> | undefined;
	try {
		fields = uiProps(source, false, undefined, path);
	} catch (err) {
		fields = undefined;
		if (!usesImportedPropsType) {
			const detail = err instanceof Error && err.message.trim() ? err.message.trim() : 'Unsupported or ambiguous Svelte prop contract';
			issues.push(detail);
		}
	}
	if (fields) checkConcretePropTypes(fields, path, issues);
	for (const st of plan.states ?? []) {
		if ('notApplicable' in st || !st.fixtureProps) continue;
		const stateProps = st.fixtureProps[path];
		if (!stateProps || typeof stateProps !== 'object') continue;
		for (const [propName, value] of Object.entries(stateProps)) {
			if (fields) {
				const field = fields.find((f) => f.name === propName);
				if (field && field.type !== 'unknown' && !matchesFieldType(field.type, value)) {
					issues.push(
						`Visual fixture prop type mismatch (state="${st.name}", prop="${propName}", expected="${field.type}", received="${valueTypeName(value)}"); widen its $props() type (e.g. ${field.type} | null)`
					);
				}
			} else if (value === null) {
				checkFallbackNullProp(source, st.name, propName, usesImportedPropsType, issues);
			}
		}
	}
}
