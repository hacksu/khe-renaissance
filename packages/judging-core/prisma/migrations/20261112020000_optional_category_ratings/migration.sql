ALTER TABLE "visit_opt_out" DROP CONSTRAINT "visit_opt_out_criterionId_fkey";

ALTER TABLE "visit_opt_out" DROP CONSTRAINT "visit_opt_out_visitId_fkey";

DROP TABLE "visit_opt_out";

CREATE TABLE "visit_category_score" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,

    CONSTRAINT "visit_category_score_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "visit_category_score_criterionId_idx" ON "visit_category_score"("criterionId");

CREATE UNIQUE INDEX "visit_category_score_visitId_criterionId_key" ON "visit_category_score"("visitId", "criterionId");

ALTER TABLE "visit_category_score" ADD CONSTRAINT "visit_category_score_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "table_visit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "visit_category_score" ADD CONSTRAINT "visit_category_score_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "judging_criterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
