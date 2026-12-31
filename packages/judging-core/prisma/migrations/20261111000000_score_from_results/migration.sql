DROP TABLE "crowd_bt_state";

ALTER TABLE "table_visit" ADD COLUMN     "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DELETE FROM "setting" WHERE "key" = 'maxJudgesPerTeam';
