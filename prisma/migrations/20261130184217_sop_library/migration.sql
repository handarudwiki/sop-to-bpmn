-- CreateTable
CREATE TABLE "SopDocument" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "createdBy" UUID,
    "title" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "extraction" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "decisions" JSONB NOT NULL DEFAULT '{}',
    "summary" JSONB NOT NULL,
    "deployed" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SopDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SopDocument_companyId_updatedAt_idx" ON "SopDocument"("companyId", "updatedAt");

-- AddForeignKey
ALTER TABLE "SopDocument" ADD CONSTRAINT "SopDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
