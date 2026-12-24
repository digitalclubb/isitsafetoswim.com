/**
 * localStorage is written by this site but read back as untrusted: another
 * version of the page, an extension or a hand edit can leave anything there.
 * Anything that is not a list of strings reads as no list rather than throwing.
 */
export function parseSaved(raw: string | null): string[] {
	if (!raw) return [];
	try {
		const value: unknown = JSON.parse(raw);
		if (!Array.isArray(value)) return [];
		return [...new Set(value.filter((x): x is string => typeof x === 'string'))];
	} catch {
		return [];
	}
}
