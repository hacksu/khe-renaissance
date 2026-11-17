ALTER TABLE "table_visit" ADD COLUMN "trackFitTrackId" TEXT;

UPDATE "table_visit" SET "trackFitTrackId" = "project"."trackId"
FROM "project"
WHERE "table_visit"."projectId" = "project"."id" AND "table_visit"."trackFitScore" IS NOT NULL;

ALTER TABLE "table_visit" ADD CONSTRAINT "table_visit_trackFitTrackId_fkey" FOREIGN KEY ("trackFitTrackId") REFERENCES "track"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "project" SET "tableNumber" = NULLIF(UPPER(BTRIM("tableNumber")), '');

DO $$
DECLARE duplicates TEXT;
BEGIN
    SELECT string_agg(format('table %s (%s)', "tableNumber", names), '; ') INTO duplicates
    FROM (
        SELECT "tableNumber", string_agg("name", ', ' ORDER BY "name") AS names
        FROM "project"
        WHERE "tableNumber" IS NOT NULL
        GROUP BY "tableNumber"
        HAVING COUNT(*) > 1
    ) AS shared;
    IF duplicates IS NOT NULL THEN
        RAISE EXCEPTION 'Give each team its own table number, then rerun the migration. Shared: %', duplicates;
    END IF;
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
