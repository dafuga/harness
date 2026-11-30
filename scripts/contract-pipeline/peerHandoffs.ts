// @harness-uid u_h2cj5iwl23
import type { IncomingBoundary, PlannedModule, PublishedShapes, Shape } from './pipeline.types';

export function incomingBoundaries(modules: PlannedModule[]) {
	const byOwner = new Map<string, IncomingBoundary[]>();
	const selected = new Set(modules.map(({ id }) => id));
	for (const unit of modules) {
		for (const edge of unit.dependencies) {
			if (!selected.has(edge.owner)) continue;
			const peers = byOwner.get(edge.owner) ?? [];
			peers.push({ ...edge, consumer: unit.id });
			byOwner.set(edge.owner, peers);
		}
	}
	return byOwner;
}

export function connectionUses(unit: PlannedModule, shapes: PublishedShapes) {
	return unit.dependencies.flatMap((edge) => {
		const owned = shapes.get(edge.owner);
		return owned ? [{ owner: edge.owner, shape: findShape(owned, edge.interface) }] : [];
	});
}

export function findShape(shapes: Shape[], name: string): Shape {
	const published = shapes.find((shape) => shape.name === name);
	if (!published) throw new Error('Missing published shape for ' + name);
	return published;
}
