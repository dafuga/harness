// @harness-uid u_kw7hf3onif
/**
 * How far a built part may lie from its design crop and still look the same to a person.
 * Colour distances are CIE76 in Lab: 2 is barely visible, 10 is plainly another colour.
 */
export const pictureLimits = {
	/** Each side of the part within 2px or 4% of the design's. */
	...{ sizePx: 2, sizeShare: 0.04 },
	/** A flat background nearer than this is the same colour. */
	sameColour: 4.5,
	/** A one-pixel line shows its colour less exactly than an area does. */
	lineColour: 7,
	/** A colour counts from this share of the part; colours this near are that colour. */
	...{ areaShare: 0.04, nearColour: 6 },
	/** Its share may differ by 5 points or 35%, and at most this many are told each way. */
	...{ areaSlack: 0.05, areaRatio: 0.35, areasTold: 2 },
	/** Corner radius within 2px or 35%. */
	...{ radiusPx: 2, radiusShare: 0.35 },
	/** Each edge of the content box within 2px or 3% of the part's size. */
	...{ contentPx: 2, contentShare: 0.03 },
	/** The weight of the content, in full-contrast pixels, within 3 pixels or 15%. */
	...{ inkSlack: 3, inkRatio: 0.15 },
	/** Of the pixels that draw something, at most this share without a like pixel within 2px. */
	difference: 0.06
};
