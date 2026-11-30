// @harness-uid u_u4zrbwr3os
import type { z } from 'zod';
import type {
	deviceProviderInventory,
	deviceLoginIntent,
	deviceSignInProvider,
	deviceSignInPrompt,
	deviceSignInRecord
} from './trackerDeviceSignIn';

export type DeviceSignInProvider = z.infer<typeof deviceSignInProvider>;
export type DeviceSignInPrompt = z.infer<typeof deviceSignInPrompt>;
export type DeviceSignInRecord = z.infer<typeof deviceSignInRecord>;

export type DeviceProviderStatus = z.infer<typeof deviceProviderInventory>[number];

export type DeviceLoginIntent = z.infer<typeof deviceLoginIntent>;
