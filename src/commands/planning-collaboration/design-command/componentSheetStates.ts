import type { ComponentContract, SheetProp, SheetState } from './componentSheet.types';

function unionLiterals(type: string): string[] | null {
	const parts = type.split(' | ').map((part) => part.trim());
	if (parts.length < 2) return null;
	const literals: string[] = [];
	for (const part of parts) {
		const match = /^'(.*)'$/.exec(part) ?? /^"(.*)"$/.exec(part);
		if (!match) return null;
		literals.push(match[1]);
	}
	return literals;
}

function unionStates(prop: SheetProp, current: unknown): SheetState[] {
	const literals = unionLiterals(prop.type);
	if (!literals || typeof current !== 'string') return [];
	return literals
		.filter((literal) => literal !== current)
		.map((literal) => ({
			id: `${prop.name}-${literal}`,
			label: `${prop.name} = '${literal}'`,
			basis: `declared union of ${prop.name}`,
			patch: { [prop.name]: literal }
		}));
}

function booleanDefaultState(prop: SheetProp): SheetState[] {
	if (prop.type !== 'boolean' || (prop.defaultText !== 'true' && prop.defaultText !== 'false'))
		return [];
	const flipped = prop.defaultText === 'false';
	return [
		{
			id: `${prop.name}-${flipped}`,
			label: `${prop.name} = ${flipped}`,
			basis: `declared default of ${prop.name}`,
			patch: { [prop.name]: flipped }
		}
	];
}

function emptyRowsState(contract: ComponentContract): SheetState[] {
	const example = contract.example;
	if (!example || !Array.isArray(example.rows) || !example.rows.length) return [];
	const hasRows = contract.props.some((prop) => prop.name === 'rows' && prop.type.endsWith('[]'));
	const hasEmptyText = contract.props.some((prop) => prop.name === 'emptyText');
	if (!hasRows || !hasEmptyText) return [];
	return [
		{
			id: 'rows-empty',
			label: 'rows empty',
			basis: 'declared emptyText branch with no rows',
			patch: { rows: [] }
		}
	];
}

/**
 * Contract states beyond the example: other declared union literals, a flipped
 * boolean default, and empty rows where the component declares `emptyText`.
 */
export function deriveComponentStates(contract: ComponentContract): SheetState[] {
	if (!contract.example) return [];
	const states: SheetState[] = [];
	for (const prop of contract.props) {
		if (prop.kind !== 'value') continue;
		states.push(...unionStates(prop, contract.example[prop.name]), ...booleanDefaultState(prop));
	}
	return [...states, ...emptyRowsState(contract)];
}
