import type { BetterAuthOptions } from 'better-auth';

type AuthEnvironment = {
	COOKIE_DOMAIN?: string;
	COOKIE_PREFIX?: string;
	EXTRA_TRUSTED_ORIGINS?: string;
};

export const sharedAuthOptions = (env: AuthEnvironment) => ({
	basePath: '/api/auth',
	trustedOrigins: [
		'http://localhost:3000',
		'http://localhost:3100',
		'http://localhost.khe.io:3000',
		'http://judge.localhost.khe.io:3100',
		'https://khe.io',
		'https://*.khe.io',
		...(env.EXTRA_TRUSTED_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean)
	],
	user: {
		additionalFields: {
			role: { type: 'string', defaultValue: 'user', required: false, input: false }
		}
	},
	rateLimit: {
		customRules: {
			'/get-session': { window: 10, max: 2000 },
			'/sign-in/social': { window: 10, max: 100 },
			'/callback/*': { window: 10, max: 200 },
			'/magic-link/verify': { window: 60, max: 300 }
		}
	},
	advanced: {
		cookiePrefix: env.COOKIE_PREFIX || 'khe',
		crossSubDomainCookies: {
			enabled: true,
			domain: env.COOKIE_DOMAIN || '.khe.io'
		}
	}
}) satisfies BetterAuthOptions;
