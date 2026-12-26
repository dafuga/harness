import type { Scope } from './contracts';
import type { OpenDeviceStore } from '@dafuga01/factory-runtime/modules/rememberOnDevice.types';
export type ResourceSettings<T> = {
	dataset: string;
	version: number;
	open: OpenDeviceStore;
	validate: (raw: unknown) => T;
	authorize: (scope: Scope) => boolean;
};
