import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHostWorkEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/trackerHostWorkEndpoint';
import type { TrackerMachineService } from '../../src/services/projects-sessions/TrackerMachineService';

const unitId = 'service.projects-sessions-tracker-local-api-service-tracker-host-work-endpoint';
const symbol = 'trackerHostWorkEndpoint';
const evidence = 'examples-cases';
const lease = '123e4567-e89b-42d3-a456-426614174000';

function claim(host: string) {
	return { run: 7, lease, host, kind: 'ssh' };
}

function fleet(recorded = true) {
	const updateHostWork = vi.fn(() => recorded);
	const machines = {
		store: { node: 'daniel-primary-mbp' },
		updateHostWork
	} as unknown as TrackerMachineService;
	return { machines, updateHostWork };
}

function post(body: string, method = 'POST') {
	return new Request('http://x/host-work', { method, body });
}

async function observe(response: Response) {
	return { status: response.status, body: await response.json() };
}

test('Records a claim for another fleet computer under its canonical name', async () => {
	const { machines, updateHostWork } = fleet();
	const body = JSON.stringify(claim('MB2'));
	const canonical = { run: 7, lease, host: 'harbor-mbp-2', kind: 'ssh' };

	const posted = await observe(await trackerHostWorkEndpoint(post(body), machines));
	const postedCall = updateHostWork.mock.lastCall;
	expect(posted).toEqual({ status: 200, body: { ok: true } });
	expect(updateHostWork).toHaveBeenLastCalledWith(canonical, false);

	const released = await observe(await trackerHostWorkEndpoint(post(body, 'DELETE'), machines));
	const releasedCall = updateHostWork.mock.lastCall;
	expect(released).toEqual({ status: 200, body: { ok: true } });
	expect(updateHostWork).toHaveBeenLastCalledWith(canonical, true);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'records-claim-for-canonical-fleet-host',
			evidence,
			file: 'records-claim-for-canonical-fleet-host.json'
		},
		[
			{
				name: 'POST with host MB2 records the claim under harbor-mbp-2 as an active claim',
				input: { method: 'POST', claim: claim('MB2') },
				output: { ...posted, updateHostWork: postedCall }
			},
			{
				name: 'DELETE with the same body releases the claim under harbor-mbp-2',
				input: { method: 'DELETE', claim: claim('MB2') },
				output: { ...released, updateHostWork: releasedCall }
			}
		]
	);
});

test('Rejects other methods and invalid claims', async () => {
	const { machines, updateHostWork } = fleet();
	const wrongMethod = await observe(
		await trackerHostWorkEndpoint(new Request('http://x/host-work'), machines)
	);
	const invalid = await observe(await trackerHostWorkEndpoint(post('{"run":0}'), machines));

	expect(wrongMethod).toEqual({
		status: 405,
		body: { error: 'host work requires POST or DELETE' }
	});
	expect(invalid).toEqual({ status: 400, body: { error: 'invalid run host work claim' } });
	expect(updateHostWork).not.toHaveBeenCalled();

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'wrong-method-or-invalid-claim-rejected',
			evidence,
			file: 'wrong-method-or-invalid-claim-rejected.json'
		},
		[
			{
				name: 'a GET request is refused with 405 before any claim is read',
				input: { method: 'GET' },
				output: wrongMethod
			},
			{
				name: 'a POST whose run is not positive is refused with 400',
				input: { method: 'POST', body: '{"run":0}' },
				output: invalid
			}
		]
	);
});

test('Rejects a claim for this computer or a computer outside the fleet', async () => {
	const { machines, updateHostWork } = fleet();
	const own = await observe(
		await trackerHostWorkEndpoint(post(JSON.stringify(claim('mac'))), machines)
	);
	const stranger = await observe(
		await trackerHostWorkEndpoint(post(JSON.stringify(claim('stranger'))), machines)
	);
	const rejected = { status: 400, body: { error: 'host work requires another fleet computer' } };

	expect(own).toEqual(rejected);
	expect(stranger).toEqual(rejected);
	expect(updateHostWork).not.toHaveBeenCalled();

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'own-or-unknown-host-rejected',
			evidence,
			file: 'own-or-unknown-host-rejected.json'
		},
		[
			{
				name: 'host mac canonicalises to this computer daniel-primary-mbp and is refused',
				input: { method: 'POST', claim: claim('mac') },
				output: own
			},
			{
				name: 'host stranger is not a fleet computer and is refused',
				input: { method: 'POST', claim: claim('stranger') },
				output: stranger
			}
		]
	);
});

test('Answers 409 when no active run or lease matches', async () => {
	const { machines, updateHostWork } = fleet(false);
	const conflict = await observe(
		await trackerHostWorkEndpoint(post(JSON.stringify(claim('box'))), machines)
	);

	expect(conflict).toEqual({
		status: 409,
		body: { error: 'host work requires an active local run and matching lease' }
	});
	expect(updateHostWork).toHaveBeenLastCalledWith(
		{ run: 7, lease, host: 'grok-box', kind: 'ssh' },
		false
	);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unmatched-lease-is-conflict',
			evidence,
			file: 'unmatched-lease-is-conflict.json'
		},
		[
			{
				name: 'host box canonicalises to grok-box and the store finds no matching run or lease',
				input: { method: 'POST', claim: claim('box') },
				output: { ...conflict, updateHostWork: updateHostWork.mock.lastCall }
			}
		]
	);
});
