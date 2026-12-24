import { env } from 'cloudflare:workers';
import { parseRange } from '#lib/util/range.ts';
import type { RequestHandler } from './$types';

export const prerender = false;

const SOURCE = '/basemap/uk.pmtiles';

type Basemap = { body: ArrayBuffer; etag: string };

// One fill per isolate: concurrent cold requests share it rather than each
// buffering 20MB, which a handful at once would push past the memory limit.
let filling: Promise<Basemap | null> | null = null;

function fill(key: string): Promise<Basemap | null> {
	filling ??= (async () => {
		// Assets stream without a Content-Length, and the Cache API needs one to
		// slice ranges, so the file is read whole. ponytail: 20MB in memory per
		// cold fill; move it to R2 if the basemap grows past ~100MB.
		const file = await env.ASSETS?.fetch(new Request(key));
		if (!file?.ok) return null;
		const body = await file.arrayBuffer();
		const etag = file.headers.get('etag') ?? '';
		await caches.default
			.put(
				key,
				new Response(body, {
					headers: {
						'content-type': 'application/octet-stream',
						'content-length': String(body.byteLength),
						'cache-control': 'public, max-age=86400',
						etag
					}
				})
			)
			.catch((err) => console.error(`[basemap] cache put failed: ${(err as Error).message}`));
		return { body, etag };
	})().finally(() => {
		filling = null;
	});
	return filling;
}

function slice({ body, etag }: Basemap, header: string | null): Response {
	const size = body.byteLength;
	const headers = { 'content-type': 'application/octet-stream', 'accept-ranges': 'bytes', etag };
	const range = parseRange(header, size);
	if (range === 'unsatisfiable') {
		return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
	}
	if (!range) return new Response(body, { headers: { ...headers, 'content-length': String(size) } });
	const { start, end } = range;
	return new Response(body.slice(start, end + 1), {
		status: 206,
		headers: {
			...headers,
			'content-length': String(end - start + 1),
			'content-range': `bytes ${start}-${end}/${size}`
		}
	});
}

/**
 * The map reads the basemap in byte ranges, and Workers static assets ignore
 * Range and send the whole 20MB file, which the PMTiles reader rejects. The
 * Cache API does honour Range on match, so the full file is cached once per
 * data centre and every tile read is sliced out of it as a 206.
 *
 * It is cached under the source path, not this one: the response-cache hook
 * looks up this URL without a Range header and would hand back the whole file.
 */
export const GET: RequestHandler = async ({ request, url }) => {
	const key = new URL(SOURCE, url).href;
	const range = request.headers.get('range');
	const match = () =>
		caches.default
			.match(new Request(key, { headers: range ? { range } : {} }))
			.catch(() => undefined);

	const hit = await match();
	if (hit) return hit;

	const basemap = await fill(key).catch(() => null);
	// No assets binding (vite dev): the dev server serves the file with ranges.
	if (!basemap) return new Response(null, { status: 307, headers: { location: SOURCE } });

	const stored = await match();
	if (stored) return stored;
	// The cache would not serve it (workers.dev, a failed put). Slice it here
	// rather than redirect to the static file, which would break the map again.
	console.error('[basemap] cache did not serve the range, slicing in memory');
	return slice(basemap, range);
};
