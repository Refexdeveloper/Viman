-- CreateEnum
CREATE TYPE "id_proof_type" AS ENUM ('PAN_CARD', 'DRIVING_LICENCE', 'AADHAAR_CARD', 'PASSPORT', 'VOTER_ID', 'OTHER');

-- CreateEnum
CREATE TYPE "registration_status" AS ENUM ('OPEN');

-- CreateTable
CREATE TABLE "visit_purposes" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_other" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visit_purposes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visitors" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT NOT NULL DEFAULT '',
    "company" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visitor_registrations" (
    "id" UUID NOT NULL,
    "registration_no" TEXT NOT NULL,
    "visitor_id" UUID NOT NULL,
    "purpose_id" UUID NOT NULL,
    "custom_purpose" TEXT NOT NULL DEFAULT '',
    "host_employee_id" UUID NOT NULL,
    "department" TEXT NOT NULL DEFAULT '',
    "visitor_count" INTEGER NOT NULL,
    "visit_date" DATE NOT NULL,
    "arrival_time" TEXT NOT NULL,
    "remarks" TEXT NOT NULL DEFAULT '',
    "id_proof_type" "id_proof_type" NOT NULL,
    "id_proof_number" TEXT NOT NULL,
    "status" "registration_status" NOT NULL DEFAULT 'OPEN',
    "photo_file" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visitor_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visit_purposes_name_key" ON "visit_purposes"("name");

-- CreateIndex
CREATE UNIQUE INDEX "visitors_mobile_key" ON "visitors"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "visitor_registrations_registration_no_key" ON "visitor_registrations"("registration_no");

-- CreateIndex
CREATE INDEX "visitor_registrations_visit_date_idx" ON "visitor_registrations"("visit_date");

-- CreateIndex
CREATE INDEX "visitor_registrations_host_employee_id_idx" ON "visitor_registrations"("host_employee_id");

-- CreateIndex
CREATE INDEX "visitor_registrations_status_idx" ON "visitor_registrations"("status");

-- One open registration for a visitor on a visit date.
CREATE UNIQUE INDEX "visitor_registrations_open_visit_key" ON "visitor_registrations"("visitor_id", "visit_date") WHERE "status" = 'OPEN';

-- AddForeignKey
ALTER TABLE "visitor_registrations" ADD CONSTRAINT "visitor_registrations_visitor_id_fkey" FOREIGN KEY ("visitor_id") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitor_registrations" ADD CONSTRAINT "visitor_registrations_purpose_id_fkey" FOREIGN KEY ("purpose_id") REFERENCES "visit_purposes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitor_registrations" ADD CONSTRAINT "visitor_registrations_host_employee_id_fkey" FOREIGN KEY ("host_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
