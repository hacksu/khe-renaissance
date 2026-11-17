CREATE TABLE "final_tie_break" (
    "projectId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "signature" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "resolvedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "final_tie_break_pkey" PRIMARY KEY ("projectId"),
    CONSTRAINT "final_tie_break_position_check" CHECK ("position" > 0),
    CONSTRAINT "final_tie_break_reason_check" CHECK (length(trim("reason")) > 0)
);

ALTER TABLE "final_tie_break" ADD CONSTRAINT "final_tie_break_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "finalist"("projectId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "final_tie_break" ADD CONSTRAINT "final_tie_break_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
