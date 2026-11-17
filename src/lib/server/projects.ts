import { prisma } from "$lib/server/prisma";
import { Prisma } from "@prisma/client";
import { normalizeTableNumber } from "judging-core/tables";

export const isTableNumberTaken = (error: unknown) =>
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' &&
    JSON.stringify(error.meta?.target ?? '').includes('tableNumber');

export const Projects = {
    getAllProjects: async () => {
        try {
            const projects = await prisma.project.findMany({
                include: {
                    members: {
                        include: { user: true }
                    },
                    Track: true
                },
                orderBy: { name: 'asc' }
            });

            return projects.map(p => ({
                ...p,
                track: p.Track?.name || p.track
            }));
        } catch (e) {
            console.error("DB Error or Schema not synced:", e);
            return [];
        }
    },

    getAllTracks: async () => {
        try {
            return await prisma.track.findMany({ orderBy: { name: 'asc' } });
        } catch (e) {
            return [];
        }
    },

    getUnassignedApplications: async () => {
        try {
            return await prisma.application.findMany({
                where: {
                    checkedIn: true,
                    projectId: null
                },
                include: { user: true },
                orderBy: { firstName: 'asc' }
            });
        } catch (e) {
            return [];
        }
    },

    createProject: async (name: string, trackId: string, tableNumber: string) => {
        let trackName = "General";
        if (trackId) {
            const t = await prisma.track.findUnique({ where: { id: trackId } });
            if (t) trackName = t.name;
        }

        return await prisma.project.create({
            data: {
                name,
                track: trackName,
                trackId: trackId || undefined,
                tableNumber: normalizeTableNumber(tableNumber)
            }
        });
    },

    updateProject: async (id: string, name: string, trackId: string, tableNumber: string) => {
        let trackName = "General";
        if (trackId) {
            const t = await prisma.track.findUnique({ where: { id: trackId } });
            if (t) trackName = t.name;
        }

        return await prisma.project.update({
            where: { id },
            data: {
                name,
                track: trackName,
                trackId: trackId || null,
                tableNumber: normalizeTableNumber(tableNumber)
            }
        });
    },

    assignParticipant: async (applicationId: string, projectId: string) => {
        return await prisma.application.update({
            where: { id: applicationId },
            data: { projectId }
        });
    },

    removeParticipant: async (applicationId: string) => {
        return await prisma.application.update({
            where: { id: applicationId },
            data: { projectId: null }
        });
    },

    deleteProject: async (id: string) => {
        return await prisma.$transaction([
            prisma.application.updateMany({ where: { projectId: id }, data: { projectId: null } }),
            prisma.pairCriterionResult.deleteMany({ where: { pairComparison: { OR: [{ projectAId: id }, { projectBId: id }] } } }),
            prisma.pairComparison.deleteMany({ where: { OR: [{ projectAId: id }, { projectBId: id }] } }),
            prisma.tableVisit.deleteMany({ where: { projectId: id } }),
            prisma.project.delete({ where: { id } }),
        ]);
    },

    getNextTableNumber: async () => {
        const projects = await prisma.project.findMany({ select: { tableNumber: true } });
        const nums = projects
            .map(p => parseInt(p.tableNumber || ''))
            .filter(n => !isNaN(n));
        return nums.length > 0 ? Math.max(...nums) + 1 : 1;
    }
};
