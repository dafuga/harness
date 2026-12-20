import { z } from 'zod';
import type { CommittedThread } from 'collaboration';
import type { ComponentManifest } from '../../../../../src/core/unitTypes';
import { hubMessages } from '../../utils/networking-security/hubThreads';

import { PrototypesFactory as Client } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';

const importProject = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
const importRevision = z.string().regex(/^[a-f0-9]{64}$/);
const hasControlChar = (value: string) => {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
};
const importAction = z.discriminatedUnion('action', [
	z.strictObject({
		action: z.literal('import'),
		project: importProject,
		name: z
			.string()
			.trim()
			.min(1)
			.max(120)
			.refine((value) => !hasControlChar(value)),
		html: z.string().min(1),
		previous: importRevision.nullable(),
		sha256: importRevision
	}),
	z.strictObject({
		action: z.literal('comment'),
		project: importProject,
		revision: importRevision,
		text: z.string().trim().min(1).max(12000),
		requestId: z.uuid(),
		threadId: z.uuid().optional()
	})
]);

export class PrototypesFactory extends Client {
	static readonly importProject = importProject;
	static readonly importRevision = importRevision;
	static readonly importAction = importAction;
	static consumers(part: string, units: ComponentManifest[]) {
		const reverse = new Map<string, Set<string>>();
		for (const unit of units) {
			const inputs = [...unit.dependencies.map((d) => d.unit), ...(unit.composition?.uses ?? [])];
			for (const input of inputs) {
				const owners = reverse.get(input) ?? new Set<string>();
				owners.add(unit.id);
				reverse.set(input, owners);
			}
		}
		const seen = new Set([part]);
		for (const id of seen) for (const owner of reverse.get(id) ?? []) seen.add(owner);
		seen.delete(part);
		return [...seen].sort();
	}

	static threads(rows: CommittedThread[], part: string, s: z.infer<typeof Client.scope>) {
		return rows
			.filter(
				({ projectId, anchor: a }) =>
					projectId === s.projectId &&
					a.entityId === part &&
					a.branch === s.branch &&
					a.commit === s.commit &&
					a.version === s.version &&
					!a.imageSha256
			)
			.map((row) => ({ id: row.id, messages: hubMessages(row) }));
	}
}
