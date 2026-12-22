import { auth } from "$lib/server/auth";
import { prisma } from "$lib/server/prisma";
import { Role } from "$lib/server/roles";
import { Utils } from "$lib/util";
import { sendApprovalRevokedEmail } from "$lib/server/email";
import { error, fail, redirect, type Actions } from "@sveltejs/kit";
import fs from "fs/promises";
import countries from "../../assets/json/countries.json";
import schools from "../../assets/json/schools.json";
import type { PageServerLoad } from "./$types";

const PHONE_RE    = /^\+?[\d\s\-().]{7,15}$/;
const GITHUB_RE   = /^https:\/\/github\.com\/.+/i;
const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\/in\/.+/;
const URL_RE      = /^https?:\/\/.+\..+/;

const notifyRevoked = (email: string) =>
  sendApprovalRevokedEmail(email).catch((e) => console.error("Failed to send revocation email", e));

class ApplicationError extends Error {}

const REQUIRED_TO_SUBMIT: [field: string, label: string][] = [
  ["first-name", "first name"],
  ["last-name", "last name"],
  ["age", "age"],
  ["phone-number", "phone number"],
  ["email", "email"],
  ["country-of-residence", "country of residence"],
  ["school", "school"],
  ["level-of-study", "level of study"],
  ["field-of-study", "major"],
  ["github-url", "GitHub URL"],
  ["tshirt-size", "T-shirt size"],
  ["heard-about-us", "how you heard about KHE"],
];
const MAX_RESUME_BYTES = 10 * 1024 * 1024;

const readResume = async (form: FormData) => {
  const file = form.get("resume");
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_RESUME_BYTES) throw new ApplicationError("Your resume must be smaller than 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
    throw new ApplicationError("Your resume must be a PDF file.");
  }
  return bytes;
};

const checkReadyToSubmit = (form: FormData) => {
  const missing = REQUIRED_TO_SUBMIT.filter(([field]) => !String(form.get(field) ?? "").trim()).map(([, label]) => label);
  if (missing.length > 0) throw new ApplicationError(`Fill in: ${missing.join(", ")}.`);
  if (!form.get("mlh-code") || !form.get("mlh-authorization")) {
    throw new ApplicationError("Agree to the MLH Code of Conduct and data sharing to submit.");
  }
};

const saveApplication = async (userId: string, form: FormData) => {
  const formValues = Utils.formToDict(form);
  const areasOfInterest = (form.getAll("areas-of-interest") as string[]).join(",");

  const phone = formValues["phone-number"] ?? "";
  if (phone && !PHONE_RE.test(phone)) throw new ApplicationError("Enter a valid phone number.");

  const email = formValues["email"] ?? "";
  if (email && !Utils.isEmail(email)) throw new ApplicationError("Enter a valid email address.");

  const age = Utils.toNumber(formValues["age"]);
  if (age && (!Number.isInteger(age) || age < 13 || age > 100)) throw new ApplicationError("Age must be between 13 and 100.");

  const github = formValues["github-url"] ?? "";
  if (github && !GITHUB_RE.test(github)) throw new ApplicationError("The GitHub URL must start with https://github.com/.");

  const linkedin = formValues["linkedin-url"] ?? "";
  if (linkedin && !LINKEDIN_RE.test(linkedin)) throw new ApplicationError("The LinkedIn URL must start with https://linkedin.com/in/.");

  const personal = formValues["personal-url"] ?? "";
  if (personal && !URL_RE.test(personal)) throw new ApplicationError("Enter a valid personal website URL.");

  const resume = await readResume(form);

  const currentApplication = await prisma.application.findUnique({
    where: { userId },
  });

  if (!currentApplication) throw new ApplicationError("Reload the page to start your application.");

  const hasChanges =
    currentApplication.firstName !== formValues["first-name"] ||
    currentApplication.lastName !== formValues["last-name"] ||
    currentApplication.phoneNumber !== formValues["phone-number"] ||
    currentApplication.email !== formValues["email"] ||
    currentApplication.countryOfResidence !==
      formValues["country-of-residence"] ||
    currentApplication.school !== formValues["school"] ||
    currentApplication.levelOfStudy !== formValues["level-of-study"] ||
    currentApplication.fieldOfStudy !== formValues["field-of-study"] ||
    currentApplication.githubUrl !== formValues["github-url"] ||
    currentApplication.projectIdea !== formValues["project-idea"] ||
    currentApplication.age !== Utils.toNumber(formValues["age"]) ||
    currentApplication.dietaryRestriction !==
      formValues["dietary-restriction"] ||
    currentApplication.gender !== formValues["gender"] ||
    currentApplication.pronouns !== formValues["pronouns"] ||
    currentApplication.personalUrl !== formValues["personal-url"] ||
    currentApplication.raceEthnicity !== formValues["race-ethnicity"] ||
    currentApplication.firstGenStudent !== formValues["first-gen-student"] ||
    currentApplication.hackatonsAttended !== formValues["hackathons-attended"] ||
    currentApplication.experienceLevel !== formValues["experience-level"] ||
    currentApplication.areasOfInterest !== areasOfInterest ||
    currentApplication.heardAboutUs !== formValues["heard-about-us"] ||
    currentApplication.linkedinUrl !== formValues["linkedin-url"] ||
    currentApplication.interestedInSponsors !== formValues["interested-in-sponsors"] ||
    currentApplication.teamPreference !== formValues["team-preference"] ||
    currentApplication.tshirtSize !== formValues["tshirt-size"] ||
    currentApplication.mlhCodeOfConduct !== !!formValues["mlh-code"] ||
    currentApplication.mlhAuthorization !== !!formValues["mlh-authorization"] ||
    currentApplication.mlhEmails !== !!formValues["mlh-emails"];

  const application = await prisma.application.update({
    data: {
      firstName: formValues["first-name"],
      lastName: formValues["last-name"],
      phoneNumber: formValues["phone-number"],
      email: formValues["email"],
      countryOfResidence: formValues["country-of-residence"],
      school: formValues["school"],
      levelOfStudy: formValues["level-of-study"],
      fieldOfStudy: formValues["field-of-study"],
      githubUrl: formValues["github-url"],
      projectIdea: formValues["project-idea"] ?? "",
      age: Utils.toNumber(formValues["age"]),
      dietaryRestriction: formValues["dietary-restriction"],
      gender: formValues["gender"],
      pronouns: formValues["pronouns"],
      personalUrl: formValues["personal-url"],
      raceEthnicity: formValues["race-ethnicity"] ?? "",
      firstGenStudent: formValues["first-gen-student"] ?? "",
      hackatonsAttended: formValues["hackathons-attended"] ?? "",
      experienceLevel: formValues["experience-level"] ?? "",
      areasOfInterest: areasOfInterest,
      heardAboutUs: formValues["heard-about-us"] ?? "",
      linkedinUrl: formValues["linkedin-url"] ?? "",
      interestedInSponsors: formValues["interested-in-sponsors"] ?? "",
      teamPreference: formValues["team-preference"] ?? "",
      tshirtSize: formValues["tshirt-size"] ?? "",
      mlhCodeOfConduct: !!formValues["mlh-code"],
      mlhAuthorization: !!formValues["mlh-authorization"],
      mlhEmails: !!formValues["mlh-emails"],
    },
    where: { userId },
  });

  if (resume) await fs.writeFile(`./resumes/${application.id}.pdf`, resume);

  return {
    application,
    hasChanges,
    previousApproved: currentApplication.approved,
    previousSubmitted: currentApplication.submitted,
  };
};

const explain = (e: unknown) => {
  if (e instanceof ApplicationError) return fail(400, { message: e.message });
  throw e;
};

export const actions: Actions = {
  save: async ({ request }) => {
    if (Utils.hasApplicationsClosed()) {
      throw error(403, "Applications for KHE 2027 are closed. Find a HacKSU organizer if you need a change.");
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
      throw error(401, "Your session has expired. Please re-login.");
    }

    const userId = session.user.id;
    const form = await request.formData();
    const saved = await saveApplication(userId, form).catch(explain);
    if ("status" in saved) return saved;
    const { application, hasChanges, previousApproved } = saved;

    if (previousApproved && hasChanges) {
      await prisma.application.update({
        where: { id: application.id },
        data: { approved: false, submitted: false },
      });
      await notifyRevoked(application.email);
    }
  },
  submit: async ({ request }) => {
    if (Utils.hasApplicationsClosed()) {
      throw error(403, "Applications for KHE 2027 are closed. Find a HacKSU organizer if you need a change.");
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
      throw error(401, "Your session has expired. Please re-login.");
    }

    const userId = session.user.id;
    const form = await request.formData();
    try {
      checkReadyToSubmit(form);
    } catch (e) {
      return explain(e);
    }
    const saved = await saveApplication(userId, form).catch(explain);
    if ("status" in saved) return saved;
    const { application } = saved;

    await prisma.application.update({
      where: { id: application.id },
      data: { submitted: true, submittedAt: new Date() },
    });
  },

  unsubmit: async ({ request }) => {
    if (Utils.hasApplicationsClosed()) {
      throw error(403, "Applications for KHE 2027 are closed. Find a HacKSU organizer if you need a change.");
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
      throw error(401, "Your session has expired. Please re-login.");
    }

    const userId = session.user.id;
    const application = await prisma.application.findUnique({ where: { userId } });
    if (!application) throw error(404, "Application not found.");

    const wasApproved = application.approved;
    await prisma.application.update({
      where: { id: application.id },
      data: { submitted: false, submittedAt: null, approved: false, approvedAt: null },
    });

    if (wasApproved) {
      await notifyRevoked(application.email);
    }
  },
};

export const load: PageServerLoad = async ({ request }) => {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    throw redirect(303, "/auth/login");
  }
  if (session.user.role === Role.JUDGE) {
    throw redirect(303, "/judge");
  }

  const userId = session.user.id;
  const applicationsClosed = Utils.hasApplicationsClosed();

  let application = await prisma.application
    .findUnique({
      where: { userId },
      omit: { userId: true },
    })
    .catch((_) => null);

  if (!application && !applicationsClosed) {
    application = await prisma.application.create({ data: { userId } });
  }

  let hasResume = false;
  try {
    if (application) {
      await fs.access(`./resumes/${application.id}.pdf`);
    } else {
      throw new Error("No application");
    }
    hasResume = true;
  } catch {
    hasResume = false;
  }

  const sortedSchools = [...schools].sort((a, b) => a.localeCompare(b));

  return { schools: sortedSchools, application, countries, hasResume, applicationsClosed };
};
