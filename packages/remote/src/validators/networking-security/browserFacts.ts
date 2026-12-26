import {
	browserListStates,
	type BrowserFacts
} from '../../models/networking-security/RemoteBrowser.types';

/** One line a person can read: no control characters, and nothing that turns the text around. */
const line = /^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]{1,80}$/u;
const isLine = (value: unknown) =>
	typeof value === 'string' && line.test(value) && value.trim() === value;

const checks: Record<string, (value: unknown) => boolean> = {
	taskTitle: isLine,
	agentName: isLine,
	state: (value) => browserListStates.some((state) => state === value)
};

/** The facts as they are, or undefined when anything is wrong or unknown. All of them are optional. */
export function browserFacts(value: unknown): BrowserFacts | undefined {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
	const valid = Object.entries(value).every(
		([name, fact]) => Object.hasOwn(checks, name) && checks[name](fact)
	);
	return valid ? { ...value } : undefined;
}
