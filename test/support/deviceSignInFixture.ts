import type { DeviceSignInRecord } from '../../src/utils/projects-sessions/trackerDeviceSignIn.types';

export const mockDeviceCode = 'MOCK-1234';
export const mockDevicePage = 'https://auth.openai.com/codex/device';

export function mockDeviceSignIn(now: number): Extract<DeviceSignInRecord, { state: 'waiting' }> {
	return {
		id: '97e31b08-6211-40df-81ba-e0acb6ac5300',
		provider: 'codex',
		state: 'waiting',
		code: mockDeviceCode,
		expiresAt: new Date(now + 120_000).toISOString()
	};
}

export const mockNpmApproval =
	'https://www.npmjs.com/login?next=/login/cli/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

export function mockNpmSignIn(now: number): Extract<DeviceSignInRecord, { state: 'waiting' }> {
	return {
		id: '8d364e19-ce70-4378-8b34-69c3993369e6',
		provider: 'npm',
		state: 'waiting',
		itemId: 'mockitem01',
		approvalUrl: mockNpmApproval,
		expiresAt: new Date(now + 120_000).toISOString()
	};
}
