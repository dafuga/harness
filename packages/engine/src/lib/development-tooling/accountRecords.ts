import { z } from 'zod';
import type { DatabasePlan } from './recordEvents.types';
import { identifier } from './recordSchema';
// Resolve the actor, owner and their roles for this account on the server.
// Only this scoped view is intended for data requested by a page.
export function accountRecords(
	db: {
		read<T>(id: string): Promise<{ revision: number; payload: T } | null>;
		create(id: string, data: object): Promise<boolean>;
		replace(id: string, expected: number, data: object): Promise<boolean>;
	},
	plan: DatabasePlan,
	identity: { actor: string; owner: string; roles?: readonly string[]; records?: readonly string[] }
) {
	const { actor, owner } = identity;
	const roles = new Set(identity.roles);
	const grants = identity.records ? new Set(identity.records) : null;
	const granted = (kind: string, collection: string, field: string) =>
		!grants || grants.has([kind, collection, field].join('.'));
	if (!actor || !owner) throw Error('Missing verified identity');
	const allowed = (rule: string) =>
		rule === 'owner' ? owner === actor : rule.startsWith('role.') && roles.has(rule.slice(5));
	const key = (collection: string, id: string) => {
		identifier.parse(collection);
		if (!id) throw Error('Missing record ID');
		return [collection, owner, id].map(encodeURIComponent).join('/');
	};
	return {
		async read(collection: string, id: string, includeEmpty = false) {
			const permitted = plan.fields.filter(
				(f) =>
					f.collection === collection && granted('read', collection, f.field) && allowed(f.read)
			);
			if (!permitted.length) return null;
			const row = await db.read<Record<string, unknown>>(key(collection, id));
			if (!row) return includeEmpty ? { revision: null, data: {} } : null;
			const data: Record<string, unknown> = {};
			for (const f of permitted) {
				let value: unknown = row.payload;
				for (const part of f.field.split('.')) {
					if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) {
						value = undefined;
						break;
					}
					value = (value as Record<string, unknown>)[part];
				}
				if (value === null || ['boolean', 'number', 'string'].includes(typeof value))
					data[f.field] = value;
			}
			return { revision: row.revision, data };
		},
		async write(
			collection: string,
			id: string,
			revision: number | null,
			changes: Record<string, unknown>,
			unset: string[] = []
		) {
			const names = [...Object.keys(changes), ...unset];
			if (
				!names.length ||
				new Set(names).size !== names.length ||
				names.some(
					(k) =>
						!plan.fields.some(
							(f) =>
								f.collection === collection &&
								f.field === k &&
								granted('write', collection, k) &&
								allowed(f.write)
						)
				)
			)
				throw new RecordPermissionError('Field access denied');
			const record = key(collection, id);
			const row = revision === null ? null : await db.read<Record<string, unknown>>(record);
			if ((row?.revision ?? null) !== revision) return false;
			const payload = row?.payload ?? {};
			for (const name of names) {
				const parts = name.split('.');
				const last = parts.pop()!;
				let target = payload;
				for (const part of parts) {
					if (!Object.hasOwn(target, part)) target[part] = {};
					const child = target[part];
					if (!child || typeof child !== 'object' || Array.isArray(child))
						throw Error('Invalid field path');
					target = child as Record<string, unknown>;
				}
				if (unset.includes(name)) delete target[last];
				else
					target[last] = z
						.union([z.string(), z.boolean(), z.number(), z.null()])
						.parse(changes[name]);
			}
			return revision === null ? db.create(record, payload) : db.replace(record, revision, payload);
		}
	};
}

export class RecordPermissionError extends Error {}
