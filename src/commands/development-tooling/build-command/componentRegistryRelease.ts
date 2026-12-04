// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { shortCommit } from '../../../../packages/reports/src/helpers/strings/shortCommit';
import { ExpectedCliError } from '../../../core/errors';
import { componentKey, packageOf } from './componentRegistry';
import type { RegistryPort, RegistryRow } from './componentRegistry.types';

const pin = (row: RegistryRow) =>
	`${row.branch ?? 'no branch'}@${row.commit ? shortCommit(row.commit) : 'no commit'}`;

/** A row that is a component, not a reservation: it exists, or its ref holds a commit of it. */
const held = (row: RegistryRow) => row.status === 'EXISTING' || Boolean(row.commit);

/** Pure: where a component of another name would stand beside this file. */
export const aliasTargets = (file: string, aliases: string[]) =>
	aliases.map((name) => posix.join(posix.dirname(file), name + posix.extname(file)));

/** Pure: the rows the list holds directly under these alias names, in the file's package. */
export function aliasRows(rows: RegistryRow[], file: string, aliases: string[]): RegistryRow[] {
	const keys = aliases.map((name) => `${packageOf(file)}:${name.toLowerCase()}`);
	const named = keys.filter((key) => key !== componentKey(file));
	return rows.filter((row) => named.includes(componentKey(row.target)));
}

/**
 * Pure: why an add may not give back the row an alias names, in one line with what to do. Only
 * the page that owns an empty PLANNED or failed reservation gives it back: undefined then.
 */
export function aliasRefusal(row: RegistryRow, page?: string): string | undefined {
	const { component: name, owner } = row;
	if (held(row))
		return `Not added: ${name} is ${row.status} under ${owner} at ${pin(row)}: an alias cannot stand for a component that exists. Run this add without the alias ${name}.`;
	if (owner === page) return undefined;
	const other = page ? `, not ${page}` : '';
	return `Not added: ${name} is ${row.status} under ${owner}${other}. Only ${owner} gives it back: run this add with --page ${owner}, or without the alias ${name}.`;
}

/** Remove each reservation as it was read; one that changed in between stays, and is named. */
export async function giveBack(port: RegistryPort, rows: RegistryRow[]): Promise<string[]> {
	const said: string[] = [];
	for (const row of rows) {
		const was = `${row.component} (${row.status} under ${row.owner})`;
		said.push(
			(await port.release(row))
				? `${was} was given back`
				: `${was} changed while it was read and is still reserved: run harness plan shared release ${row.target} --page ${row.owner}`
		);
	}
	return said;
}

/**
 * `harness plan shared release`: the owning page gives back a PLANNED or failed reservation.
 * Nothing to release is said and is no error; another page's reservation and an existing
 * component are refused with one line.
 */
export async function releaseReserved(port: RegistryPort, file: string, page: string) {
	const name = posix.basename(file).replace(/\.[^.]+$/, '');
	const row = (await port.view()).find((seen) => componentKey(seen.target) === componentKey(file));
	if (!row) return `${name} is not reserved: nothing to release.`;
	const { component, owner } = row;
	if (held(row))
		throw new ExpectedCliError(
			`Not released: ${component} is ${row.status} under ${owner} at ${pin(row)}. Only a PLANNED or failed reservation is released.`
		);
	if (owner !== page)
		throw new ExpectedCliError(
			`Not released: ${component} is ${row.status} under ${owner}, not ${page}. Only ${owner} releases it; to build it for ${page} instead, run harness plan shared take ${row.target} --page ${page}.`
		);
	if (!(await port.release(row)))
		throw new ExpectedCliError(
			`Not released: ${component} changed while it was read. Run the command again.`
		);
	return `${component} is released: ${page} no longer reserves it. Mark the plans that name it again (harness plan page <Page> --shared-only).`;
}
