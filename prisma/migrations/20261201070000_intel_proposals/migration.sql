-- AlterTable
ALTER TABLE "SopDocument" ADD COLUMN "proposals" JSONB NOT NULL DEFAULT '[]';
