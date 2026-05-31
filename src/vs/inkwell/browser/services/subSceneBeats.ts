/*---------------------------------------------------------------------------------------------
 *  Inkwell — sub-scene beats.
 *
 *  A scene of 1500 words often contains 3-7 internal beats (turning points,
 *  reveals, escalations). Writers struggle to reorder within a scene because
 *  the prose looks like one block. Sub-scene beats let the writer mark
 *  beat boundaries inline with a special comment:
 *
 *    <!--BEAT: she discovers the letter-->
 *
 *  This service parses those markers out of a scene body and returns the
 *  paragraph indices where each beat begins. A future Plan-mode view can
 *  reorder beats inside a scene; for now, the line clinic and the corkboard
 *  can show the beat list per scene.
 *--------------------------------------------------------------------------------------------*/

export interface SubBeat {
	name: string;
	startParaIdx: number;
}

const BEAT_RE = /<!--\s*BEAT:\s*([^-]+?)\s*-->/g;

export function extractSubBeats(body: string): SubBeat[] {
	const paragraphs = body.split(/\n\n+/);
	const out: SubBeat[] = [];
	for (let i = 0; i < paragraphs.length; i++) {
		const p = paragraphs[i];
		BEAT_RE.lastIndex = 0;
		let m: RegExpExecArray | null;
		while ((m = BEAT_RE.exec(p))) {
			out.push({ name: m[1].trim(), startParaIdx: i });
		}
	}
	return out;
}

export function stripBeatMarkers(body: string): string {
	return body.replace(BEAT_RE, '').replace(/\n{3,}/g, '\n\n');
}
