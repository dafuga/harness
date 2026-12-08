export interface FakeClockTimer {
	at: number;
	resolve: () => void;
}
