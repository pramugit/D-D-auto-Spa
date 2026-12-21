-- AlterTable
ALTER TABLE "full_service_records" ADD COLUMN     "bookingId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "full_service_records_bookingId_key" ON "full_service_records"("bookingId");

-- AddForeignKey
ALTER TABLE "full_service_records" ADD CONSTRAINT "full_service_records_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

