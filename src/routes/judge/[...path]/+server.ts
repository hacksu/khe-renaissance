import { env } from '$env/dynamic/public';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params, url }) => {
    const judgeApp = env.PUBLIC_JUDGE_APP_URL?.replace(/\/$/, '');
    if (!judgeApp) throw error(503, 'Judging happens in the judge app, but PUBLIC_JUDGE_APP_URL is not set.');
    throw redirect(307, `${judgeApp}/judge${params.path ? `/${params.path}` : ''}${url.search}`);
};
