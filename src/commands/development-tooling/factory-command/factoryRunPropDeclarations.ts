import ts from 'typescript';
import { uiTypeMembers } from './factoryUiProps';
import { uiDeclaration } from './factoryUiTypeFacts';
import type { PropFields, PropTarget } from './factoryRunPropDeclarations.types';

function signature(fields: PropFields) {
	return (
		'{ ' + fields.map((f) => f.name + (f.optional ? '?' : '') + ': ' + f.type).join('; ') + ' }'
	);
}

// Round-trip through the pinned reader's grammar before inserting inline types into instructions.
function recordFields(type: string) {
	const source = uiDeclaration('type RecordShape = ' + type);
	const node = source.statements[0];
	if (
		source.statements.length !== 1 ||
		!ts.isTypeAliasDeclaration(node) ||
		!ts.isTypeLiteralNode(node.type)
	)
		return undefined;
	const members = uiTypeMembers(node.type.members, 0);
	return signature(members) === type ? members : undefined;
}

export function normalizedType(type: string) {
	if (!type.startsWith('{')) return true;
	try {
		return !!recordFields(type.replace(/(?:\[\])+$/, ''));
	} catch {
		return false;
	}
}

function scalarOrArray(type: string) {
	if (type.endsWith('[]')) return '[]';
	if (type === 'string') return '""';
	if (type === 'number') return '0';
	if (type === 'boolean') return 'false';
	return undefined;
}

// Bound nested shapes, including cycles. Never guess values for opaque named types.
function defaultFor(target: PropTarget) {
	let remaining = 512;
	function record(fields: PropFields, depth: number): string | undefined {
		const members = [];
		for (const field of fields) {
			if (field.optional) continue;
			const value = empty(field.type, depth + 1);
			if (value === undefined) return undefined;
			members.push(field.name + ': ' + value);
		}
		return members.length ? '{ ' + members.join(', ') + ' }' : '{}';
	}
	function empty(type: string, depth: number): string | undefined {
		if (depth > 8 || --remaining < 0) return undefined;
		const literal = scalarOrArray(type);
		if (literal) return literal;
		const shape = target.typeShapes?.find((s) => s.name === type);
		if (shape)
			return 'values' in shape ? JSON.stringify(shape.values[0]) : record(shape.fields, depth);
		const fields = type.startsWith('{') ? recordFields(type) : undefined;
		return fields ? record(fields, depth) : undefined;
	}
	return empty;
}

function declaration(target: PropTarget) {
	const bindings = [];
	const empty = defaultFor(target);
	for (const field of target.props) {
		if (field.optional) bindings.push(field.name);
		else {
			const value = empty(field.type, 0);
			if (value === undefined) return undefined;
			bindings.push(field.name + ' = ' + value);
		}
	}
	return (
		'Verbatim props for ' +
		target.path +
		'\nlet { ' +
		bindings.join(', ') +
		' }: ' +
		signature(target.props) +
		' = $props();'
	);
}

export function propDeclarations(targets: PropTarget[]) {
	const lines = [];
	for (const target of targets) {
		if (!target.props.length) continue;
		const text = declaration(target);
		if (text) lines.push(text);
	}
	if (!lines.length) return '';
	return (
		[
			'Copy each declaration below verbatim into its own instance script. Keep the listed type-only imports. Do not replace inline records with aliases or change defaults, types or optionality. These per-file declarations take precedence over syntax examples.',
			...lines
		].join('\n') + '\n'
	);
}

// These two non-record signatures belong only to the reviewed Reminders source blobs.
export const chipLeading = "'monitor' | 'dot'";
export const mouseHandler = '(event: MouseEvent) => void';
export function approvedReminderFields(api: PropTarget & { blob: string; componentName: string }) {
	const root = 'packages/hub/src/built/';
	const page =
		api.path === root + 'pages/HubRemindersPage.svelte' &&
		api.componentName === 'HubRemindersPage' &&
		api.blob === 'a207bb9c2863441dbcf0f7d7af84929faed0e49c';
	const button =
		api.path === root + 'components/shared-primitives/NewReminderButton.svelte' &&
		api.componentName === 'NewReminderButton' &&
		api.blob === '468453e5fc591928f386c53f566493ec53b99517';
	function rootHandler(name: string) {
		return (button && name === 'onclick') || (page && name === 'onNewReminder');
	}
	function allowed(fields: PropFields, owner: string) {
		return fields.every(({ name, type, optional }) => {
			if (type === chipLeading)
				return page && owner === 'HubRemindersChip' && name === 'leading' && !optional;
			if (type !== mouseHandler) return true;
			if (!optional) return false;
			if (!owner) return rootHandler(name);
			return page && owner === 'HubRemindersRow' && ['onOpen', 'onDone', 'onSnooze'].includes(name);
		});
	}
	return (
		allowed(api.props, '') &&
		(api.typeShapes ?? []).every(
			(shape) => !('fields' in shape) || allowed(shape.fields, shape.name)
		)
	);
}
