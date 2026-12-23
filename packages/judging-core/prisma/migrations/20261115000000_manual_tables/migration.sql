CREATE TABLE "manual_assignment" (
    "judgeId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manual_assignment_pkey" PRIMARY KEY ("judgeId","projectId")
);

CREATE INDEX "manual_assignment_projectId_idx" ON "manual_assignment"("projectId");

ALTER TABLE "manual_assignment" ADD CONSTRAINT "manual_assignment_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "manual_assignment" ADD CONSTRAINT "manual_assignment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
