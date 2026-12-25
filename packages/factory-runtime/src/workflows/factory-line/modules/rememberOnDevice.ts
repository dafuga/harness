// @harness-uid u_zagiz2bcfz
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { OpenDeviceStore, RememberSettings } from './rememberOnDevice.types';

const schema = z.strictObject({ format: z.enum(['json', 'text']) });

/** Blocked, missing or damaged storage never throws: a read gives null and a write false. */
export function rememberOnDevice(settings: RememberSettings) {
	const { format } = moduleSettings('remember-on-device', schema, settings);
	return {
		read(open: OpenDeviceStore, key: string | null): unknown {
			try {
				const raw = key === null ? null : (open()?.getItem(key) ?? null);
				if (raw === null) return null;
				return format === 'json' ? (JSON.parse(raw) as unknown) : raw;
			} catch {
				return null;
			}
		},
		write(open: OpenDeviceStore, key: string | null, value: unknown): boolean {
			try {
				const store = key === null ? null : open();
				const raw = format === 'json' ? JSON.stringify(value) : value;
				if (!store || typeof raw !== 'string') return false;
				store.setItem(key as string, raw);
				return true;
			} catch {
				return false;
			}
		}
	};
}
