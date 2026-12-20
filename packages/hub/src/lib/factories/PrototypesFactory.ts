import type { z } from 'zod';
import type { CommittedThread } from 'collaboration';
import type { ComponentManifest } from '../../../../../src/core/unitTypes';
import { hubMessages } from '../../utils/networking-security/hubThreads';

import { PrototypesFactory as Client } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
type Target = z.infer<typeof Client.target>;
type Images = readonly { sha256: string; state: string; viewport: string }[];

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

	static published(images: Images, target: Target) {
		return images.some(
			(i) =>
				i.sha256 === target.imageSha256 &&
				i.state === target.state &&
				i.viewport === target.viewport
		);
	}

	static threads(
		rows: CommittedThread[],
		part: string,
		s: z.infer<typeof Client.scope>,
		images: Images
	) {
		return rows
			.filter(
				({ projectId, anchor: a }) =>
					projectId === s.projectId &&
					a.entityId === part &&
					a.branch === s.branch &&
					a.commit === s.commit &&
					a.version === s.version
			)
			.flatMap((row) => {
				const { imageSha256, state, viewport, region } = row.anchor;
				const target =
					imageSha256 === null
						? null
						: Client.target.safeParse({ imageSha256, state, viewport, region }).data;
				if (target === undefined || (target && !this.published(images, target))) return [];
				return [{ id: row.id, target, messages: hubMessages(row) }];
			});
	}
}
