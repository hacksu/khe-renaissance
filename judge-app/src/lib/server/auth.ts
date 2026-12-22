import { env } from "$env/dynamic/private";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { sharedAuthOptions } from "judging-core/auth-options";
import { prisma } from "judging-core/prisma";

export const auth = betterAuth({
    ...sharedAuthOptions(env),
    database: prismaAdapter(prisma, {
        provider: "postgresql",
    })
});
