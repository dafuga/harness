import type { z } from 'zod';
import type { CommittedThread } from 'collaboration';
import type { ComponentManifest } from '../../../../../src/core/unitTypes';
import { hubMessages } from '../../utils/networking-security/hubThreads';

import { PrototypesFactory as Client } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
export class PrototypesFactory extends Client {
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
