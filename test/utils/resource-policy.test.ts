import { expect, test } from 'vitest';
import {
	mib,
	resourceRequestSchema,
	scopedVerificationLabel
} from '../../src/core/execution-runtimes/resourceTypes';
import {
	impossibleRequest,
	resourcePolicy,
	resourcePressure
} from '../../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';
import { config, job, snapshot } from '../support/resourceFixture';
test('CPU is a fraction of overall usable capacity and admission retains ten percent', () => {
	const task = job();
	expect(
		resourcePolicy([task], snapshot({ cpuAvailableCores: 2, cpuUsedPercent: 80 }), config).granted
	).toEqual([task.id]);
	expect(
		resourcePolicy([task], snapshot({ cpuAvailableCores: 1, cpuUsedPercent: 90 }), config).granted
	).toEqual([]);
	expect(resourcePressure(snapshot({ cpuAvailableCores: 0.9, cpuUsedPercent: 91 }), config)).toBe(
		'CPU reserve is exhausted'
	);
});
test('memory admission retains both the percentage reserve and the absolute floor', () => {
	const task = job({ memoryMiB: 512 });
	expect(
		resourcePolicy([task], snapshot({ memoryAvailableBytes: 2560 * mib }), config).granted
	).toEqual([task.id]);
	expect(
		resourcePolicy([task], snapshot({ memoryAvailableBytes: 2048 * mib }), config).granted
	).toEqual([]);
	expect(
		resourcePolicy(
			[task],
			snapshot({ memoryTotalBytes: 64 * 1024 * mib, memoryAvailableBytes: 6.5 * 1024 * mib }),
			config
		).granted
	).toEqual([]);
	const constrained = snapshot({
		usableCores: 0.5,
		cpuAvailableCores: 0.5,
		cpuUsedPercent: 0,
		memoryTotalBytes: 1024 * mib,
		memoryAvailableBytes: 650 * mib
	});
	const lite = job({ cpus: 0.25, memoryMiB: 256 });
	expect(impossibleRequest(lite, constrained, config)).toBe(false);
	expect(resourcePolicy([lite], constrained, config).granted).toEqual([lite.id]);
	const ordinary = snapshot({ memoryTotalBytes: 4096 * mib, memoryAvailableBytes: 2048 * mib });
	expect(resourcePolicy([lite], ordinary, config).granted).toEqual([]);
});
test('agent tests precede coding and environment checks, with FIFO within each priority', () => {
	const environment = job({ priority: 'environment', sequence: 1 }),
		coding = job({ priority: 'coding', sequence: 2 }),
		later = job({ priority: 'agent-test', sequence: 4 }),
		first = job({ priority: 'agent-test', sequence: 3 });
	expect(
		resourcePolicy(
			[environment, coding, later, first],
			snapshot({ cpuAvailableCores: 2, cpuUsedPercent: 80 }),
			config
		).granted
	).toEqual([first.id]);
	expect(
		resourcePolicy(
			[environment, coding],
			snapshot({ cpuAvailableCores: 2, cpuUsedPercent: 80 }),
			config
		).granted
	).toEqual([coding.id]);
});
test('existing reservations account for work which has not reached its peak yet', () => {
	const running = job({ state: 'running', cpus: 5 }),
		waiting = job({ cpus: 5, sequence: 2 });
	expect(resourcePolicy([running, waiting], snapshot(), config).granted).toEqual([]);
	expect(
		resourcePolicy(
			[job({ state: 'running', memoryMiB: 12000 }), job({ sequence: 2, memoryMiB: 3000 })],
			snapshot(),
			config
		).granted
	).toEqual([]);
});
test('a running model call is charged what it uses, and keeps its budget for nested work', () => {
	// dcnuc3, 7 Dec: six model calls used 1.4 of 8 cores while four more waited behind 6 reserved cores.
	const host = snapshot({
		...{ logicalCores: 8, usableCores: 8, cpuUsedPercent: 18, cpuAvailableCores: 6.5 },
		...{ memoryTotalBytes: 64 * 1024 * mib, memoryAvailableBytes: 53 * 1024 * mib }
	});
	const call = (changes: Parameters<typeof job>[0]) =>
		job({ label: 'Module task CLI', memoryMiB: 2048, ...changes });
	const running = Array.from({ length: 6 }, () => call({ state: 'running' }));
	const queued = [2, 3, 4, 5].map((sequence) => call({ sequence }));
	expect(resourcePolicy([...running, ...queued], host, config).granted).toEqual(
		queued.map((one) => one.id)
	);
	const nested = job({ parentId: running[0].id, sequence: 9 });
	expect(resourcePolicy([...running, nested], host, config).granted).toEqual([nested.id]);
	// Their use still counts: twenty of them leave no whole core for other work, eighteen do.
	const many = Array.from({ length: 20 }, () => call({ state: 'running' }));
	const other = job({ sequence: 9 });
	expect(resourcePolicy([...many, other], host, config).granted).toEqual([]);
	expect(resourcePolicy([...many.slice(2), other], host, config).granted).toEqual([other.id]);
});
test.each([
	{ status: 'unavailable' as const },
	{ sampledAt: Date.now() - 30000 },
	{ sampledAt: Date.now() + 30000 },
	{ sampledAt: NaN },
	{ cpuAvailableCores: NaN },
	{ cpuUsedPercent: NaN },
	{ cpuUsedPercent: null },
	{ memoryAvailableBytes: NaN },
	{ memoryPressure: 'warning' as const },
	{ memoryPressure: 'critical' as const },
	{ memoryPressure: 'unknown' as const }
])('unknown, stale and pressured telemetry holds new work: %j', (changes) => {
	expect(resourcePolicy([job()], snapshot(changes), config).granted).toEqual([]);
});
test('requests which can never fit fail instead of waiting forever', () => {
	expect(impossibleRequest(resourceRequestSchema.parse({ cpus: 10 }), snapshot(), config)).toBe(
		true
	);
	expect(
		impossibleRequest(resourceRequestSchema.parse({ memoryMiB: 16000 }), snapshot(), config)
	).toBe(true);
	expect(impossibleRequest(resourceRequestSchema.parse({ cpus: 1 }), snapshot(), config)).toBe(
		false
	);
});

test.each([{ cpuAvailableCores: 2.5, cpuUsedPercent: 75 }, { memoryAvailableBytes: 2560 * mib }])(
	'nested admissions preserve live system headroom as well as the parent budget: %j',
	(changes) => {
		const parent = job({ state: 'running', cpus: 4, memoryMiB: 12000 });
		const first = job({ parentId: parent.id, sequence: 2 }),
			second = job({ parentId: parent.id, sequence: 3 });
		expect(resourcePolicy([parent, first, second], snapshot(changes), config).granted).toEqual([
			first.id
		]);
	}
);
test('nested agent tests precede environment checks across different active parents', () => {
	const environment = job({ state: 'running', cpus: 2 }),
		coding = job({ state: 'running', cpus: 2, sequence: 2 });
	const background = job({ parentId: environment.id, priority: 'environment', sequence: 3 });
	const agent = job({ parentId: coding.id, priority: 'agent-test', sequence: 4 });
	expect(
		resourcePolicy(
			[environment, coding, background, agent],
			snapshot({ cpuAvailableCores: 2.5, cpuUsedPercent: 75 }),
			config
		).granted
	).toEqual([agent.id]);
});

test.each([2, 3, 5])(
	'eligible descendants can finish when an older sibling waits behind %i occupied ancestor pools',
	(depth) => {
		const ancestors = [job({ state: 'running', memoryMiB: 2048 })];
		for (let i = 1; i < depth; i++)
			ancestors.push(
				job({ state: 'running', memoryMiB: 2048, parentId: ancestors[i - 1].id, sequence: i + 1 })
			);
		const sibling = job({ parentId: ancestors[0].id, sequence: depth + 1 });
		const descendant = job({ parentId: ancestors.at(-1)!.id, sequence: depth + 2 });
		expect(resourcePolicy([...ancestors, sibling, descendant], snapshot(), config).granted).toEqual(
			[descendant.id]
		);
	}
);
test('memory pressure still admits scoped verification checks, and only them', () => {
	const full = job({ id: 'full', sequence: 1 });
	const scoped = job({ id: 'scoped', sequence: 2, label: scopedVerificationLabel });
	const warning = resourcePolicy([full, scoped], snapshot({ memoryPressure: 'warning' }), config);
	expect(warning.granted).toEqual(['scoped']);
	expect(resourcePolicy([full], snapshot({ memoryPressure: 'warning' }), config)).toMatchObject({
		granted: [],
		reason: 'Memory pressure is warning'
	});
	const running = { ...scoped, state: 'running' as const };
	const child = job({ id: 'child', sequence: 3, parentId: 'scoped' });
	expect(
		resourcePolicy([running, child], snapshot({ memoryPressure: 'warning' }), config).granted
	).toEqual(['child']);
	const low = snapshot({ memoryPressure: 'warning', memoryAvailableBytes: 100 * mib });
	expect(resourcePolicy([scoped], low, config).granted).toEqual([]);
});
test('normal macOS sample above reserves admits a build task and reports real contention reason', () => {
	const normal = snapshot({
		usableCores: 10,
		cpuAvailableCores: 4,
		cpuUsedPercent: 60,
		memoryTotalBytes: 36 * 1024 * mib,
		memoryAvailableBytes: 12_908_855_296,
		memoryPressure: 'normal'
	});
	const build = job({ id: 'build', priority: 'coding', cpus: 1, memoryMiB: 2048, sequence: 5 });
	expect(resourcePolicy([build], normal, config)).toEqual({ granted: ['build'], reason: null });
	const running = [1, 2, 3, 4].map((seq) =>
		job({ id: `r${seq}`, state: 'running', cpus: 1, memoryMiB: 2048, sequence: seq })
	);
	expect(resourcePolicy([...running, build], normal, config)).toEqual({
		granted: [],
		reason: 'Waiting for CPU and memory reservations'
	});
});
