ALTER TABLE "user" ADD COLUMN     "judgeTrackId" TEXT;

UPDATE "user" SET "judgeTrackId" = "track"."id" FROM "track" WHERE "user"."judgeTrack" = "track"."name";

ALTER TABLE "user" DROP COLUMN "judgeTrack";

ALTER TABLE "user" ADD CONSTRAINT "user_judgeTrackId_fkey" FOREIGN KEY ("judgeTrackId") REFERENCES "track"("id") ON DELETE SET NULL ON UPDATE CASCADE;
