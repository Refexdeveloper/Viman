ALTER TYPE "registration_status" ADD VALUE 'CHECKED_IN';
ALTER TYPE "registration_status" ADD VALUE 'CHECKED_OUT';

ALTER TABLE "visitor_registrations" ADD COLUMN "token_hash" TEXT;
ALTER TABLE "visitor_registrations" ADD COLUMN "token_issued_at" TIMESTAMP(3);
ALTER TABLE "visitor_registrations" ADD COLUMN "checked_in_at" TIMESTAMP(3);
ALTER TABLE "visitor_registrations" ADD COLUMN "checked_out_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "visitor_registrations_token_hash_key" ON "visitor_registrations"("token_hash");
