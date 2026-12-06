// @harness-uid u_kw7hf3onif

export type Box = { left: number; top: number; right: number; bottom: number };

export type DesignPicture = {
	name: string;
	file: string;
	sha256: string;
	bytes: Buffer;
	width: number;
	height: number;
	x: number;
	y: number;
};
