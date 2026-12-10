CREATE TYPE "approval_state" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "visitor_registrations" ADD COLUMN "approval_state" "approval_state" NOT NULL DEFAULT 'NOT_REQUIRED';
ALTER TABLE "visitor_registrations" ADD COLUMN "decided_at" TIMESTAMP(3);

CREATE INDEX "visitor_registrations_approval_state_idx" ON "visitor_registrations"("approval_state");
