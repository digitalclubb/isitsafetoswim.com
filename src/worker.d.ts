// The few Workers runtime types the server code touches. Declared by hand
// because `wrangler types` emits runtime globals that clash with the DOM types
// the components are checked against.

// Cloudflare's per-data-centre cache.
interface CacheStorage {
	readonly default: Cache;
}

declare module 'cloudflare:workers' {
	interface KV {
		get(key: string): Promise<string | null>;
		get<T>(key: string, type: 'json'): Promise<T | null>;
		getWithMetadata<M>(key: string): Promise<{ value: string | null; metadata: M | null }>;
		put(
			key: string,
			value: string,
			options?: { expirationTtl?: number; metadata?: unknown }
		): Promise<void>;
		delete(key: string): Promise<void>;
		list<M>(options: { prefix: string; cursor?: string }): Promise<{
			keys: Array<{ name: string; metadata?: M }>;
			list_complete: boolean;
			cursor?: string;
		}>;
	}
	type EmailAddress = string | { email: string; name: string };
	interface SendEmail {
		send(message: {
			from: EmailAddress;
			to: EmailAddress;
			replyTo?: EmailAddress;
			subject: string;
			text: string;
			html?: string;
			headers?: Record<string, string>;
		}): Promise<{ messageId: string }>;
	}
	interface RateLimit {
		limit(options: { key: string }): Promise<{ success: boolean }>;
	}
	export const env: {
		MAP_KV: KV;
		ALERTS_KV: KV;
		EMAIL: SendEmail;
		ALERT_SIGNUP_LIMIT: RateLimit;
		ASSETS: { fetch(request: Request): Promise<Response> };
	};
	export function waitUntil(promise: Promise<unknown>): void;
}
