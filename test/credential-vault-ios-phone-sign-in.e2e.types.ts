import type { nativePhone } from './support/credential-vault/nativePhone';

export type Phone = ReturnType<typeof nativePhone>;

export interface TokenCall {
	url: string;
	method: string;
	contentType: string;
	body: string;
}
