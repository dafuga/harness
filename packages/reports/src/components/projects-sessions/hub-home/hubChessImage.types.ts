// @harness-uid u_hubchessimgtyp
export interface ChessPictureInput {
	imageUrl?: string | null;
	fen?: string | null;
	lastMove?: { from?: string; to?: string; san?: string } | null;
	alt?: string | null;
	caption?: string | null;
}

export interface ChessPictureResult {
	src: string;
	alt: string;
	caption?: string;
}
