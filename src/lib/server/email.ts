import { env } from "$env/dynamic/private";
import { google } from "googleapis";
import { Settings } from "$lib/server/settings";
import { prisma } from "$lib/server/prisma";
import { createEmailMessage, escapeHtml } from "./email-message";

const approvalEmailText = (discordInvite: string | null) =>
    `Hi there,

Great news! Your application to Kent Hack Enough 2027 has been approved.

The event will take place on March 6-7th. More updates will be shared soon, so stay tuned.
${discordInvite ? `
In the meantime, be sure to join our community Discord:
${discordInvite}
` : ''}
And remember to sign up on our Devpost page so you will be able to submit your project during the hackathon:
https://khe-2027.devpost.com/

If you have any questions at all, feel free to reach out. We are here to help.

Thanks,
Kent Hack Enough 2027 Team`;

const approvalEmailHtml = (discordInvite: string | null) =>
    `<p>Hi there,</p>
<p>Great news! Your application to <strong>Kent Hack Enough 2027</strong> has been approved.</p>
<p>The event will take place on <strong>March 6-7</strong>. More updates will be shared soon, so stay tuned.</p>
${discordInvite ? `<p>In the meantime, be sure to join our community Discord:<br>
<a href="${escapeHtml(discordInvite)}">${escapeHtml(discordInvite)}</a></p>` : ''}
<p>And remember to sign up on our Devpost page so you will be able to submit your project during the hackathon:<br>
<a href="https://khe-2027.devpost.com/">https://khe-2027.devpost.com/</a></p>
<p>If you have any questions at all, feel free to reach out. We are here to help.</p>
<p>Thanks,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

const REVOKED_EMAIL_TEXT =
    `Hi there, 
You have made changes to your application and that has caused your approval to be revoked.
Please wait for staff to review your application again. If you have any questions, feel free to reach out.
Thanks,
Kent Hack Enough 2027 Team`;

const REVOKED_EMAIL_HTML =
    `<p>Hi there,</p>
<p>You have made changes to your application and that has caused your approval to be revoked.</p>
<p>Please wait for staff to review your application again. If you have any questions, feel free to reach out.</p>
<p>Thanks,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

const MANUALLY_REVOKED_EMAIL_TEXT =
    `Hi there,

Due to a discrepancy in your application, we have had to revoke your approval for Kent Hack Enough 2027.
Please review your application and make any necessary changes. Once updated, our staff will review your application again.

If you have any questions, feel free to reach out.
Thanks,
Kent Hack Enough 2027 Team`;

const MANUALLY_REVOKED_EMAIL_HTML =
    `<p>Hi there,</p>
<p>Due to a discrepancy in your application, we have had to revoke your approval for <strong>Kent Hack Enough 2027</strong>.</p>
<p>Please review your application and make any necessary changes. Once updated, our staff will review your application again.</p>
<p>If you have any questions, feel free to reach out.</p>
<p>Thanks,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

const JUDGE_FEEDBACK_EMAIL_SUBJECT = "Your Judge Feedback - Kent Hack Enough 2027";

const feedbackEmailText = (projectName: string, snippets: string[]) =>
    `Hi there,

Here is the judge feedback for your project "${projectName}" at Kent Hack Enough 2027.

${snippets.map((s, i) => `--- Feedback ${i + 1} ---\n${s}`).join('\n\n')}

Thank you for participating!

Best,
Kent Hack Enough 2027 Team`;

const feedbackEmailHtml = (projectName: string, snippets: string[]) =>
    `<p>Hi there,</p>
<p>Here is the judge feedback for your project "<strong>${escapeHtml(projectName)}</strong>" at Kent Hack Enough 2027.</p>
${snippets.map(s => `<blockquote style="border-left:3px solid #ccc;margin:12px 0;padding:8px 12px;color:#333;">${escapeHtml(s).replace(/\n/g, '<br>')}</blockquote>`).join('\n')}
<p>Thank you for participating!</p>
<p>Best,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

const oauth2Client = new google.auth.OAuth2(
    env.GMAIL_CLIENT_ID,
    env.GMAIL_CLIENT_SECRET,
    "https://developers.google.com/oauthplayground"
);

oauth2Client.setCredentials({
    refresh_token: env.GMAIL_REFRESH_TOKEN,
});

const gmailClient = google.gmail({ version: "v1", auth: oauth2Client });

const deliver = async (to: string, subject: string, text: string, html: string) => {
    const from = env.GMAIL_FROM || env.GMAIL_USER || "staff@khe.io";
    await gmailClient.users.messages.send({
        userId: "me",
        requestBody: { raw: Buffer.from(createEmailMessage(from, to, subject, text, html)).toString("base64url") },
    });
};

export const sendApprovalEmail = async (to: string) => {
    const discordInvite = await Settings.getDiscordInvite();
    await deliver(to, "Your application to KHE has been approved!", approvalEmailText(discordInvite), approvalEmailHtml(discordInvite));
};

export const sendApprovalRevokedEmail = (to: string) =>
    deliver(to, "Your KHE application approval has been revoked", REVOKED_EMAIL_TEXT, REVOKED_EMAIL_HTML);

export const sendManualRevocationEmail = (to: string) =>
    deliver(to, "Your KHE application approval has been revoked", MANUALLY_REVOKED_EMAIL_TEXT, MANUALLY_REVOKED_EMAIL_HTML);

export type FeedbackEmail = { to: string; projectName: string; snippets: string[] };

export const feedbackEmails = async (): Promise<FeedbackEmail[]> => {
    const projects = await prisma.project.findMany({
        select: {
            name: true,
            tableVisits: {
                where: { status: 'completed', feedback: { not: null } },
                select: { feedback: true }
            },
            members: { select: { user: { select: { email: true } } } }
        }
    });
    return projects.flatMap((project) => {
        const snippets = project.tableVisits
            .map((visit) => visit.feedback!.trim())
            .filter(Boolean)
            .sort(() => Math.random() - 0.5);
        if (snippets.length === 0) return [];
        return project.members.map((member) => ({ to: member.user.email, projectName: project.name, snippets }));
    });
};

export const sendFeedbackEmail = ({ to, projectName, snippets }: FeedbackEmail) =>
    deliver(to, JUDGE_FEEDBACK_EMAIL_SUBJECT, feedbackEmailText(projectName, snippets), feedbackEmailHtml(projectName, snippets));

const REMINDER_EMAIL_TEXT =
    `Hi there,

We noticed you have started an account but haven't submitted your application for Kent Hack Enough 2027 yet!

The deadline is approaching fast, so please head over to our website (https://khe.io/profile) and complete your application as soon as possible.

If you have any questions or need assistance, feel free to reply to this email.

Best,
Kent Hack Enough 2027 Team`;

const REMINDER_EMAIL_HTML =
    `<p>Hi there,</p>
<p>We noticed you have started an account but haven't submitted your application for <strong>Kent Hack Enough 2027</strong> yet!</p>
<p>The deadline is approaching fast, so please head over to our website (<a href="https://khe.io/profile">khe.io/profile</a>) and complete your application as soon as possible.</p>
<p>If you have any questions or need assistance, feel free to reply to this email.</p>
<p>Best,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

export const sendReminderEmail = (to: string) =>
    deliver(to, "Don't forget to submit your application for KHE 2027!", REMINDER_EMAIL_TEXT, REMINDER_EMAIL_HTML);

const MAGIC_LINK_EMAIL_TEXT = (url: string) => `Hi there,

Here is your magic link to log in to Kent Hack Enough 2027:
${url}

If you did not request this, you can ignore this email.

Thanks,
Kent Hack Enough 2027 Team`;

const MAGIC_LINK_EMAIL_HTML = (url: string) => `<p>Hi there,</p>
<p>Here is your magic link to log in to <strong>Kent Hack Enough 2027</strong>:</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#E11D48;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;">Login to KHE 2027</a></p>
<p>Or copy and paste this link: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
<p>If you did not request this, you can ignore this email.</p>
<p>Thanks,<br>
<strong>Kent Hack Enough 2027 Team</strong></p>`;

const REMINDER_SIGNUP_TEXT = `Hi there,

You're on the list! We'll send you an email when signups open for Kent Hack Enough 2027 (March 6-7, 2027).

We can't wait to see you there.

Thanks,
Kent Hack Enough Team`;

const REMINDER_SIGNUP_HTML = `<p>Hi there,</p>
<p>You're on the list! We'll send you an email when signups open for <strong>Kent Hack Enough 2027</strong> (March 6-7, 2027).</p>
<p>We can't wait to see you there.</p>
<p>Thanks,<br>
<strong>Kent Hack Enough Team</strong></p>`;

export const sendReminderSignupConfirmation = (to: string) =>
    deliver(to, "You're on the list for KHE 2027!", REMINDER_SIGNUP_TEXT, REMINDER_SIGNUP_HTML);

export const sendMagicLinkEmail = (to: string, url: string) =>
    deliver(to, "Login to Kent Hack Enough 2027", MAGIC_LINK_EMAIL_TEXT(url), MAGIC_LINK_EMAIL_HTML(url));
