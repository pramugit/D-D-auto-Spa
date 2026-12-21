-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('MONTHLY', 'DAILY');

-- AlterTable
ALTER TABLE "salary_payments" ADD COLUMN     "dailyRate" DECIMAL(10,2),
ADD COLUMN     "payType" "PayType" NOT NULL DEFAULT 'MONTHLY';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "dailyRate" DECIMAL(10,2),
ADD COLUMN     "payType" "PayType" NOT NULL DEFAULT 'MONTHLY';
