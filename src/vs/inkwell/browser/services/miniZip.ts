/*---------------------------------------------------------------------------------------------
 *  Inkwell — tiny STORE-mode ZIP encoder.
 *
 *  No deflate, no compression — just concatenated local file records + central
 *  directory, valid for EPUB and DOCX containers (both tolerate STORE).
 *
 *  ~200 lines, pure JS, runs in the sandbox. Returns the ZIP bytes as a
 *  Uint8Array which the main process writes to disk via writeBinary (base64).
 *--------------------------------------------------------------------------------------------*/

// CRC-32 table
const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		let c = i;
		for (let j = 0; j < 8; j++) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
		t[i] = c >>> 0;
	}
	return t;
})();

function crc32(bytes: Uint8Array): number {
	let c = 0xFFFFFFFF;
	for (let i = 0; i < bytes.length; i++) {
		c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
	}
	return (c ^ 0xFFFFFFFF) >>> 0;
}

function utf8(s: string): Uint8Array {
	return new TextEncoder().encode(s);
}

interface ZipEntry {
	name: string;
	data: Uint8Array;
	crc: number;
	size: number;
	offset: number;
}

function writeUint16LE(arr: number[], v: number) { arr.push(v & 0xFF, (v >>> 8) & 0xFF); }
function writeUint32LE(arr: number[], v: number) {
	arr.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF);
}

function pushBytes(out: number[], b: Uint8Array) { for (let i = 0; i < b.length; i++) { out.push(b[i]); } }

export class MiniZip {
	private entries: ZipEntry[] = [];
	private out: number[] = [];

	add(name: string, content: string | Uint8Array): void {
		const data = typeof content === 'string' ? utf8(content) : content;
		const nameBytes = utf8(name);
		const crc = crc32(data);
		const offset = this.out.length;

		// Local file header
		writeUint32LE(this.out, 0x04034b50);
		writeUint16LE(this.out, 20);             // version needed
		writeUint16LE(this.out, 0x0800);         // bit 11 = UTF-8 name
		writeUint16LE(this.out, 0);              // method = STORE
		writeUint16LE(this.out, 0);              // mod time
		writeUint16LE(this.out, 0);              // mod date
		writeUint32LE(this.out, crc);
		writeUint32LE(this.out, data.length);    // compressed = original
		writeUint32LE(this.out, data.length);
		writeUint16LE(this.out, nameBytes.length);
		writeUint16LE(this.out, 0);              // extra
		pushBytes(this.out, nameBytes);
		pushBytes(this.out, data);

		this.entries.push({ name, data, crc, size: data.length, offset });
	}

	build(): Uint8Array {
		const cdStart = this.out.length;
		for (const e of this.entries) {
			const nameBytes = utf8(e.name);
			writeUint32LE(this.out, 0x02014b50);
			writeUint16LE(this.out, 20);                // version made by
			writeUint16LE(this.out, 20);                // version needed
			writeUint16LE(this.out, 0x0800);            // UTF-8 flag
			writeUint16LE(this.out, 0);                 // method STORE
			writeUint16LE(this.out, 0);                 // mod time
			writeUint16LE(this.out, 0);                 // mod date
			writeUint32LE(this.out, e.crc);
			writeUint32LE(this.out, e.size);
			writeUint32LE(this.out, e.size);
			writeUint16LE(this.out, nameBytes.length);
			writeUint16LE(this.out, 0);                 // extra
			writeUint16LE(this.out, 0);                 // comment
			writeUint16LE(this.out, 0);                 // disk number
			writeUint16LE(this.out, 0);                 // internal attrs
			writeUint32LE(this.out, 0);                 // external attrs
			writeUint32LE(this.out, e.offset);
			pushBytes(this.out, nameBytes);
		}
		const cdSize = this.out.length - cdStart;

		writeUint32LE(this.out, 0x06054b50);
		writeUint16LE(this.out, 0);                     // disk number
		writeUint16LE(this.out, 0);                     // disk with CD
		writeUint16LE(this.out, this.entries.length);   // total entries on disk
		writeUint16LE(this.out, this.entries.length);   // total entries
		writeUint32LE(this.out, cdSize);
		writeUint32LE(this.out, cdStart);
		writeUint16LE(this.out, 0);                     // comment

		return Uint8Array.from(this.out);
	}
}

export function bytesToBase64(bytes: Uint8Array): string {
	let s = '';
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
	}
	return btoa(s);
}
