ALTER TABLE "judging_criterion" ADD COLUMN     "trackOnly" BOOLEAN NOT NULL DEFAULT false;

UPDATE "judging_criterion" SET "trackOnly" = true WHERE "slug" IN ('trackFit', 'track-fit');
