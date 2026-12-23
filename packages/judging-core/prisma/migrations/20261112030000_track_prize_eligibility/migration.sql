ALTER TABLE "judging_criterion" DROP COLUMN "trackOnly";

INSERT INTO "judging_criterion" ("id", "slug", "name", "order", "optional")
VALUES
    (gen_random_uuid()::text, 'technicality', 'Tech', 1, false),
    (gen_random_uuid()::text, 'creativity', 'Creativity', 2, false),
    (gen_random_uuid()::text, 'mostLearned', 'Learned', 3, false),
    (gen_random_uuid()::text, 'overall', 'Vibe', 4, false)
ON CONFLICT ("slug") DO UPDATE
SET "name" = EXCLUDED."name", "order" = EXCLUDED."order", "optional" = false;

UPDATE "judging_criterion" SET "optional" = false WHERE "slug" IN ('trackFit', 'track-fit');
