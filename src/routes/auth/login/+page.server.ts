import { auth } from "$lib/server/auth";
import { Role } from "$lib/server/roles";
import { redirect } from "@sveltejs/kit";
import type { SocialProvider } from "better-auth/social-providers";
import type { PageServerLoad } from "./$types";

type Provider = {
    name: string;
    icon: string,
    provider: SocialProvider
}
const PROVIDERS: Provider[] = [
    {
        icon: "discord",
        name: "Discord",
        provider: "discord"
    },
    {
        icon: "github",
        name: "Github",
        provider: "github"
    },
    {
        icon: "google",
        name: "Google",
        provider: "google"
    },
]

export const load: PageServerLoad = async ({ request, url }) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session) {
        throw redirect(303, session.user.role === Role.JUDGE ? "/judge" : "/profile");
    }

    return { providers: PROVIDERS, fromJudgeApp: url.searchParams.has("judge") };
};
