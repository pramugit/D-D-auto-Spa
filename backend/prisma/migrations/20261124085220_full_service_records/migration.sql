-- CreateEnum
CREATE TYPE "UsagePattern" AS ENUM ('HIGH', 'NORMAL', 'LOW');

-- CreateEnum
CREATE TYPE "OilType" AS ENUM ('MINERAL', 'SEMI_SYNTHETIC', 'FULLY_SYNTHETIC');

-- CreateEnum
CREATE TYPE "FullServiceStage" AS ENUM ('WAITING', 'IN_PROGRESS', 'QUALITY_CHECK', 'READY', 'COMPLETED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'SERVICE_REPORT';
ALTER TYPE "NotificationType" ADD VALUE 'SERVICE_REMINDER';

-- CreateTable
CREATE TABLE "full_service_records" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "stage" "FullServiceStage" NOT NULL DEFAULT 'WAITING',
    "odometerKm" INTEGER NOT NULL,
    "usagePattern" "UsagePattern" NOT NULL,
    "oilType" "OilType" NOT NULL,
    "oilGrade" TEXT NOT NULL,
    "oilBrand" TEXT,
    "oilLiters" DECIMAL(5,2),
    "oilFilterReplaced" BOOLEAN NOT NULL DEFAULT false,
    "airFilterReplaced" BOOLEAN NOT NULL DEFAULT false,
    "warningLights" TEXT[],
    "dashboardPhotoUrl" TEXT,
    "serviceHistoryNotes" TEXT,
    "mechanicNotes" TEXT,
    "customerInstructions" TEXT,
    "intervalKm" INTEGER NOT NULL,
    "timeLimitMonths" INTEGER NOT NULL,
    "avgDailyKm" DECIMAL(8,2),
    "nextServiceKm" INTEGER NOT NULL,
    "nextServiceDate" DATE NOT NULL,
    "reminderDate" DATE NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "stickerPrintedAt" TIMESTAMP(3),
    "reportSentAt" TIMESTAMP(3),
    "reminderSentAt" TIMESTAMP(3),

    CONSTRAINT "full_service_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "full_service_records_vehicleId_createdAt_idx" ON "full_service_records"("vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "full_service_records_stage_reminderDate_idx" ON "full_service_records"("stage", "reminderDate");

-- AddForeignKey
ALTER TABLE "full_service_records" ADD CONSTRAINT "full_service_records_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "full_service_records" ADD CONSTRAINT "full_service_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "full_service_records" ADD CONSTRAINT "full_service_records_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

