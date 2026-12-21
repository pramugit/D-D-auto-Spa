-- AlterEnum
ALTER TYPE "PayType" ADD VALUE 'WEEKLY';

-- AlterTable
ALTER TABLE "salary_payments" ADD COLUMN     "weeklyRate" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "weeklyRate" DECIMAL(10,2);
