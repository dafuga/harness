// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { canonicalContract } from '../contracts-command/contractSemantics';
import type { ContractJsonField } from '../contracts-command/contractHistory.types';
import type {
	ChangeAction,
	ChangeCounts,
	ChangePlan,
	ChangeRow,
	ContractEdit,
	ContractField,
	ContractItem,
	ContractSides
} from './planChange.types';

const fields: ContractField[] = ['inputs', 'outputs', 'errors'];
const noun = { inputs: 'input', outputs: 'output', errors: 'error' } as const;
const forms = ['optional-prop', 'optional-snippet', 'variant-value'];
const same = (a: unknown, b: unknown) =>
	canonicalContract((a ?? null) as ContractJsonField) ===
	canonicalContract((b ?? null) as ContractJsonField);
/** True when every value the earlier type allowed is still allowed: the same type, or a union with members added. */
function widened(before: string, after: string) {
	const members = (type: string) => type.split('|').map((m) => m.trim());
	const now = new Set(members(after));
	return members(before).every((m) => now.has(m));
}
function itemBreak(field: ContractField, item: ContractItem, next: ContractItem | undefined) {
	const what = noun[field] + ' ' + item.name;
	if (!next) return 'removes or renames ' + what;
	if (!same(item.default, next.default)) return 'changes the default of ' + what;
	if (next.required === true && item.required !== true) return 'makes ' + what + ' required';
	const typed = field === 'inputs' ? widened(item.type, next.type) : item.type === next.type;
	return typed ? null : 'changes the type of ' + what;
}
/**
 * Lists how the new contract of a shared unit would break an existing user. Only additions pass:
 * an item that is removed or renamed, a changed default, a newly required input and a narrowed or
 * changed type are each named. An empty list means every existing caller still fits.
 */
export function contractBreaks(before: ContractSides, after: ContractSides): string[] {
	const breaks: string[] = [];
	for (const field of fields) {
		const now = new Map(after[field].map((item) => [item.name, item]));
		for (const item of before[field]) {
			const fault = itemBreak(field, item, now.get(item.name));
			if (fault) breaks.push(fault);
		}
	}
	const old = new Set(before.inputs.map((item) => item.name));
	for (const item of after.inputs)
		if (!old.has(item.name) && item.required !== false)
			breaks.push('adds a required input ' + item.name);
	return breaks;
}
function added(edit: ContractEdit): ContractItem {
	const { name, type = 'unknown', required = true } = edit;
	return { name, type, required, ...('default' in edit ? { default: edit.default } : {}) };
}
function altered(item: ContractItem, edit: ContractEdit): ContractItem[] {
	if (edit.op === 'remove') return [];
	if (edit.op === 'rename') return [{ ...item, name: edit.to ?? '' }];
	if (edit.op === 'change-default') return [{ ...item, default: edit.default }];
	return [{ ...item, type: item.type + " | '" + (edit.value ?? '') + "'" }];
}
/** The contract a shared unit would have after the proposed edits. An edit of an unknown item is refused. */
export function editedContract(before: ContractSides, edits: ContractEdit[]): ContractSides {
	const copy = (items: ContractItem[]) => items.map((item) => ({ ...item }));
	const after = {
		inputs: copy(before.inputs),
		outputs: copy(before.outputs),
		errors: copy(before.errors)
	};
	for (const edit of edits) {
		const list = after[edit.field],
			at = list.findIndex((item) => item.name === edit.name);
		if (edit.op === 'add') list.push(added(edit));
		else if (at < 0)
			throw new ExpectedCliError('The contract has no ' + noun[edit.field] + ' ' + edit.name + '.');
		else list.splice(at, 1, ...altered(list[at], edit));
	}
	return after;
}
/** What a shared adapt row lacks or breaks, or nothing when it is complete and additive. */
function sharedAdaptFault(row: ChangeRow) {
	if (!Array.isArray(row.users)) return 'A shared adapt row lacks its user list: ' + row.part;
	const compatibility = row.compatibility;
	if (!compatibility?.statement?.trim() || !forms.includes(compatibility.form))
		return 'A shared adapt row lacks its compatibility statement: ' + row.part;
	const breaks = contractBreaks(compatibility.before, compatibility.after);
	if (!breaks.length) return null;
	return 'Incompatible shared change: ' + breaks.map((b) => row.part + ' ' + b).join('; ');
}
const keptOnChange = (row: ChangeRow) =>
	row.action === 'keep' && (row.group === 'shared' ? row.sheetChanged === true : row.changed);
/**
 * Checks a finished change plan by rule, with no model: a part whose design changed is not kept,
 * a shared unit is adapted only with its users and a compatibility statement, and its new contract
 * breaks no existing user. Returns the count of each decision.
 */
export function checkChangePlan(plan: ChangePlan): ChangeCounts {
	const count: Record<ChangeAction, number> = { keep: 0, adapt: 0, new: 0, replace: 0 };
	const adapted = plan.rows.filter((row) => row.action === 'adapt' && row.shared);
	for (const row of plan.rows) {
		count[row.action] += 1;
		if (keptOnChange(row))
			throw new ExpectedCliError('A keep row sits on a changed region: ' + row.part);
	}
	for (const row of adapted) {
		const fault = sharedAdaptFault(row);
		if (fault) throw new ExpectedCliError(fault);
	}
	return { ...count, sharedAdapt: adapted.length };
}
