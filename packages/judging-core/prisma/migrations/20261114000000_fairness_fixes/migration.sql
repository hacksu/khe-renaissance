ALTER TABLE "table_visit" ADD COLUMN "trackFitTrackId" TEXT;

UPDATE "table_visit" SET "trackFitTrackId" = "project"."trackId"
FROM "project"
WHERE "table_visit"."projectId" = "project"."id" AND "table_visit"."trackFitScore" IS NOT NULL;

ALTER TABLE "table_visit" ADD CONSTRAINT "table_visit_trackFitTrackId_fkey" FOREIGN KEY ("trackFitTrackId") REFERENCES "track"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "project" SET "tableNumber" = NULLIF(UPPER(BTRIM("tableNumber")), '');

DO $$
DECLARE
    shared RECORD;
    suffix INTEGER;
    candidate TEXT;
BEGIN
    FOR shared IN
        SELECT "id", "tableNumber" FROM (
            SELECT "id", "tableNumber", "name", row_number() OVER (PARTITION BY "tableNumber" ORDER BY "name", "id") AS position
            FROM "project"
            WHERE "tableNumber" IS NOT NULL
        ) AS numbered
        WHERE position > 1
        ORDER BY "tableNumber", position
    LOOP
        suffix := 2;
        LOOP
            candidate := format('%s.%s', shared."tableNumber", suffix);
            EXIT WHEN NOT EXISTS (SELECT 1 FROM "project" WHERE "tableNumber" = candidate);
            suffix := suffix + 1;
        END LOOP;
        UPDATE "project" SET "tableNumber" = candidate WHERE "id" = shared."id";
    END LOOP;
END $$;

CREATE UNIQUE INDEX "project_tableNumber_key" ON "project"("tableNumber");

CREATE TABLE "finalist" (
    "projectId" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finalist_pkey" PRIMARY KEY ("projectId")
);

CREATE TABLE "final_vote" (
    "id" TEXT NOT NULL,
    "judgeId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "place" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "final_vote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "final_vote_projectId_idx" ON "final_vote"("projectId");

CREATE UNIQUE INDEX "final_vote_judgeId_place_key" ON "final_vote"("judgeId", "place");

CREATE UNIQUE INDEX "final_vote_judgeId_projectId_key" ON "final_vote"("judgeId", "projectId");

ALTER TABLE "finalist" ADD CONSTRAINT "finalist_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "final_vote" ADD CONSTRAINT "final_vote_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "final_vote" ADD CONSTRAINT "final_vote_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "finalist"("projectId") ON DELETE CASCADE ON UPDATE CASCADE;
