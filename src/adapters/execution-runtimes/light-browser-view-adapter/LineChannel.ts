import type { Duplex } from 'node:stream';

/** Larger than any picture that fits one sealed packet. */
const answerLimit = 300_000;

/** One connection that carries one question at a time: a line of JSON out, a line of JSON back. */
export class LineChannel {
	private waiting?: ReturnType<typeof Promise.withResolvers<unknown>>;
	private readonly parts: Buffer[] = [];
	private size = 0;
	closed = false;

	constructor(private readonly stream: Duplex) {
		stream.on('data', (part: Buffer) => this.receive(part));
		for (const end of ['end', 'close', 'error']) stream.on(end, () => this.close());
	}

	async ask(question: object, timeoutMs: number): Promise<unknown> {
		if (this.closed || this.waiting) throw new Error('The browser connection is not free.');
		const waiting = (this.waiting = Promise.withResolvers<unknown>());
		const timer = setTimeout(() => this.close(), timeoutMs);
		this.stream.write(JSON.stringify(question) + '\n');
		return waiting.promise.finally(() => clearTimeout(timer));
	}

	/** A late, broken or unasked answer could be taken for the next one, so the connection ends. */
	close(): void {
		if (this.closed) return;
		this.closed = true;
		this.parts.length = 0;
		this.stream.destroy();
		this.waiting?.reject(new Error('The browser connection ended.'));
		this.waiting = undefined;
	}

	private receive(part: Buffer): void {
		if (this.closed) return;
		this.size += part.length;
		this.parts.push(part);
		const end = part.indexOf('\n');
		const ended = end === part.length - 1;
		if (!this.waiting || this.size > answerLimit || (end !== -1 && !ended)) this.close();
		else if (ended) this.answer(Buffer.concat(this.parts.splice(0)).toString('utf8'));
	}

	private answer(line: string): void {
		this.size = 0;
		try {
			const value: unknown = JSON.parse(line);
			const { waiting } = this;
			this.waiting = undefined;
			waiting?.resolve(value);
		} catch {
			this.close();
		}
	}
}
