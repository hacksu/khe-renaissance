import { prisma } from "$lib/server/prisma";
import type { Actions, PageServerLoad } from "./$types";
import { fail } from "@sveltejs/kit";
import { bulkEmailRun, startBulkEmail } from "$lib/server/bulk-email";
import {
  sendApprovalEmail,
  sendManualRevocationEmail,
  sendReminderEmail,
} from "$lib/server/email";
import fs from "fs/promises";

export const actions: Actions = {
  approve: async ({ request }) => {
    const form = await request.formData();
    const id = form.get("id") as string;

    if (!id) {
      return;
    }

    const application = await prisma.application.findFirst({
      where: { id },
      include: { user: true },
    });

    if (!application) {
      return;
    }

    const newApprovedStatus = !application.approved;

    await prisma.application.update({
      where: { id },
      data: {
        approved: newApprovedStatus,
        approvedAt: newApprovedStatus ? new Date() : null,
        checkedIn: newApprovedStatus ? application.checkedIn : false,
      },
    });

    const address = application.email || application.user.email;
    try {
      await (newApprovedStatus ? sendApprovalEmail(address) : sendManualRevocationEmail(address));
    } catch (e) {
      console.error("Failed to send approval status email", e);
      return fail(502, {
        message: `${newApprovedStatus ? "Approved" : "Approval removed"}, but the email to ${address} could not be sent. Tell them directly.`,
      });
    }
  },
  checkIn: async ({ request }) => {
    const form = await request.formData();
    const id = form.get("id") as string;

    if (!id) {
      return;
    }

    await prisma.application.updateMany({
      where: { id },
      data: { checkedIn: true },
    });
  },
  unCheckIn: async ({ request }) => {
    const form = await request.formData();
    const id = form.get("id") as string;

    if (!id) {
      return;
    }

    await prisma.application.updateMany({
      where: { id },
      data: { checkedIn: false },
    });
  },
  delete: async ({ request }) => {
    const form = await request.formData();
    const id = form.get("id") as string;

    if (!id) {
      return;
    }

    const { count } = await prisma.application.deleteMany({ where: { id } });
    if (count > 0) await fs.rm(`./resumes/${id}.pdf`, { force: true });
  },
  sendReminders: async () => {
    const usersToRemind = await prisma.user.findMany({
      where: {
        OR: [{ role: null }, { role: { notIn: ["staff", "judge"] } }],
        NOT: {
          Application: {
            some: {
              submitted: true,
            },
          },
        },
      },
      select: {
        email: true,
      },
    });

    const emails = usersToRemind.map((user) => user.email).filter(Boolean);
    if (!startBulkEmail("reminder", emails, sendReminderEmail)) {
      return fail(409, { message: "Reminder emails are already being sent." });
    }
  },
};

export const load: PageServerLoad = async () => {
  const applications = await prisma.application.findMany({
    include: {
      user: true,
    },
    orderBy: [{ approved: "desc" }, { updatedAt: "desc" }],
  });

  const applicationsWithResume = await Promise.all(
    applications.map(async (app) => {
      try {
        await fs.access(`./resumes/${app.id}.pdf`);
        return { ...app, hasResume: true };
      } catch {
        return { ...app, hasResume: false };
      }
    }),
  );

  return {
    applications: applicationsWithResume,
    reminderRun: bulkEmailRun("reminder"),
  };
};
