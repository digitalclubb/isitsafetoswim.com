import { error } from '@sveltejs/kit';
import { notifyChanges } from '#lib/alerts/notify.ts';
import { computeMapColours } from '#lib/map/compute.ts';
import { writeColours, writeRainfall, writeSpills } from '#lib/map/kv.ts';
import { CRON_SECRET } from '$app/env/private';
import type { RequestHandler } from './$types';

export const prerender = false;

/**
 * Hourly cron target, called by the isitsafetoswim-cron Worker (cron/).
 * Recomputes every beach's verdict and writes the colour blob the map reads.
 * Secured by CRON_SECRET, sent as a bearer token.
 */
export const GET: RequestHandler = async ({ request }) => {
	const secret = CRON_SECRET;
	if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
		throw error(401, 'unauthorised');
	}

	const now = new Date();
	const { blob, spills, rainfall, computed, skipped, total, feedFailed } = await computeMapColours(
		now,
		request.signal
	);

	// Rainfall is written ahead of the colours guard because the location page
	// reads it instead of calling the flood-monitoring host itself, so it must
	// not be withheld by an unrelated verdict failure. A null blob means the
	// batch was too thin to replace the stored one. The write is caught because
	// it is the first of three: a KV hiccup here must not abort the run and
	// leave the map and spills unrefreshed as well.
	const rainfallWritten = rainfall
		? await writeRainfall(rainfall).then(
				() => true,
				() => false
			)
		: false;

	// A backstop: profiles now come from the daily cache so a profile outage no
	// longer drops beaches, but a catastrophic failure (e.g. the whole compute)
	// still should not overwrite a good snapshot with a mostly-neutral one.
	if (computed < total * 0.5) {
		return Response.json({
			ok: false,
			reason: 'too few beaches computed, keeping the previous snapshot',
			computed,
			skipped,
			total,
			rainfallWritten
		});
	}

	// Spills share the colours guard deliberately: both are written only on a
	// healthy run, so a partial outage keeps the last good snapshot of each
	// rather than a mostly-empty one.
	await writeColours(blob);
	await writeSpills({ generatedAt: blob.generatedAt, spills });

	// Alerts read the snapshot just written, and only after it is safely
	// stored: a failure here must never cost the map its refresh.
	const alerts = await notifyChanges(blob, feedFailed).catch(() => null);
	return Response.json({
		ok: true,
		generatedAt: blob.generatedAt,
		computed,
		skipped,
		total,
		spills: spills.length,
		rainfallWritten,
		alerts
	});
};
