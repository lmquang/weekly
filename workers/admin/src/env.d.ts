interface D1Result<T = Record<string, unknown>> {
	results: T[];
	success: boolean;
	meta?: {
		changes?: number;
		duration?: number;
	};
}

interface D1PreparedStatement {
	bind(...values: unknown[]): D1PreparedStatement;
	first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
	run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
	all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
	prepare(query: string): D1PreparedStatement;
	batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface ExecutionContext {
	waitUntil(promise: Promise<unknown>): void;
}

interface CfRequestInit extends RequestInit {
	cf?: {
		cacheTtl?: number;
		cacheEverything?: boolean;
	};
}

declare namespace Cloudflare {
	interface Env {
		CF_ACCESS_TEAM_DOMAIN?: string;
		CF_ACCESS_AUD?: string;
		DEV_BYPASS_ACCESS?: string;
	}
}
