/** The resource gate's memory brake: facts about this computer, judged by the policy. */
import { groupReader } from './group';
import { footprintsLater, freePercentLater, processesLater, totalMiB } from './hostAsync';
import { heavyBrake, renderProcess } from './policy';
import { largestGroups } from './sweep';

let cached: { at: number; value: Promise<string | null> } | undefined;

async function measure(): Promise<string | null> {
	const [processes, footprints, free] = await Promise.all([
		processesLater(),
		footprintsLater(),
		freePercentLater()
	]);
	const groups = largestGroups(processes, footprints, await groupReader());
	// A virtual machine is a standing service, not a job that the queue is waiting out.
	const services = processes.filter((p) => /Virtualization|qemu/.test(p.command)).map((p) => p.pid);
	return heavyBrake({
		freePercent: free,
		totalMiB: totalMiB(),
		sharedGroupMiB: groups.find((group) => group.shared)?.mib ?? 0,
		render: renderProcess(footprints, services)
	});
}

/** Sampled at most every 15 seconds. A failed reading never blocks the queue by itself. */
export function memoryBrake(now = Date.now()): Promise<string | null> {
	if (!cached || now - cached.at >= 15_000)
		cached = { at: now, value: measure().catch(() => null) };
	return cached.value;
}
