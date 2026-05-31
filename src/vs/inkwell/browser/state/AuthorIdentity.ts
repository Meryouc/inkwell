/*---------------------------------------------------------------------------------------------
 *  Inkwell — author identity.
 *
 *  Name + contact details used by the Shunn-style manuscript-format exporter
 *  and the query-letter generator. Lives in localStorage because it's personal
 *  to the user, not the manuscript — moves with them across projects.
 *--------------------------------------------------------------------------------------------*/

export interface AuthorIdentity {
	legalName: string;
	penName: string;
	addressLine1: string;
	addressLine2: string;
	city: string;
	stateRegion: string;
	postalCode: string;
	country: string;
	email: string;
	phone: string;
	agency?: string;        // when represented; printed instead of address
}

const KEYS: (keyof AuthorIdentity)[] = [
	'legalName', 'penName', 'addressLine1', 'addressLine2', 'city',
	'stateRegion', 'postalCode', 'country', 'email', 'phone', 'agency',
];

export function readAuthor(): AuthorIdentity {
	const out = {} as AuthorIdentity;
	for (const k of KEYS) {
		try { out[k] = localStorage.getItem('inkwell.author.' + k) ?? ''; }
		catch { out[k] = ''; }
	}
	return out;
}

export function writeAuthor(a: Partial<AuthorIdentity>): void {
	for (const k of KEYS) {
		try {
			const v = a[k];
			if (typeof v === 'string') { localStorage.setItem('inkwell.author.' + k, v); }
		} catch { /* skip */ }
	}
}

/**
 * Header block for Shunn modern manuscript format. Six lines, top-left of the
 * title page, single-spaced.
 *
 *   Author Legal Name
 *   Address line 1
 *   Address line 2 (optional)
 *   City, State Postal
 *   Country (optional)
 *   email · phone
 *
 * If `agency` is set, address lines collapse to "c/o Agency" + agency contact.
 */
export function shunnHeaderLines(a: AuthorIdentity): string[] {
	const lines: string[] = [];
	lines.push(a.legalName || a.penName || '');
	if (a.agency) {
		lines.push('c/o ' + a.agency);
	} else {
		if (a.addressLine1) { lines.push(a.addressLine1); }
		if (a.addressLine2) { lines.push(a.addressLine2); }
		const cityLine = [a.city, a.stateRegion, a.postalCode].filter(Boolean).join(' ');
		if (cityLine) { lines.push(cityLine); }
		if (a.country) { lines.push(a.country); }
	}
	const contact = [a.email, a.phone].filter(Boolean).join(' · ');
	if (contact) { lines.push(contact); }
	return lines.filter(Boolean);
}
