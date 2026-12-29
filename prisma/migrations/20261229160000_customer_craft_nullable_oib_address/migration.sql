-- AlterEnum
ALTER TYPE "CustomerType" ADD VALUE 'CRAFT';

-- AlterTable
ALTER TABLE "Customer" ALTER COLUMN "oib" DROP NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "address" DROP NOT NULL;
