-- CreateTable
CREATE TABLE "TaxpayerProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tin" TEXT NOT NULL,
    "branchCode" TEXT NOT NULL DEFAULT '00000',
    "fullName" TEXT NOT NULL,
    "tradeName" TEXT NOT NULL,
    "rdoCode" TEXT NOT NULL,
    "rdoName" TEXT NOT NULL,
    "registeredAddress" TEXT NOT NULL,
    "taxpayerType" TEXT NOT NULL,
    "psicCode" TEXT NOT NULL,
    "lineOfBusiness" TEXT NOT NULL,
    "registrationDate" DATETIME NOT NULL,
    "regime" TEXT NOT NULL DEFAULT 'EIGHT_PERCENT',
    "corCorrected" BOOLEAN NOT NULL DEFAULT false,
    "vatRegistered" BOOLEAN NOT NULL DEFAULT false,
    "invoiceSerialStart" INTEGER NOT NULL DEFAULT 1,
    "invoiceSerialEnd" INTEGER NOT NULL DEFAULT 500,
    "signatureImagePath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "address" TEXT,
    "tin" TEXT,
    "email" TEXT,
    "defaultCurrency" TEXT NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" TEXT,
    "rate" REAL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receivedAt" DATETIME NOT NULL,
    "clientId" TEXT NOT NULL,
    "projectId" TEXT,
    "grossForeign" REAL NOT NULL,
    "currency" TEXT NOT NULL,
    "fxRate" REAL NOT NULL,
    "fxRateSource" TEXT NOT NULL DEFAULT 'BSP',
    "fxRateDate" DATETIME NOT NULL,
    "grossPHP" REAL NOT NULL,
    "bankFeesPHP" REAL NOT NULL DEFAULT 0,
    "invoiceSerial" TEXT,
    "importBatchId" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Payment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Payment_invoiceSerial_fkey" FOREIGN KEY ("invoiceSerial") REFERENCES "ServiceInvoice" ("serial") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Payment_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ServiceInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "serial" TEXT NOT NULL,
    "bookletNo" INTEGER NOT NULL,
    "issuedAt" DATETIME,
    "clientId" TEXT,
    "description" TEXT,
    "amountPHP" REAL,
    "status" TEXT NOT NULL DEFAULT 'unused',
    "voidReason" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ServiceInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "occurredAt" DATETIME NOT NULL,
    "payee" TEXT NOT NULL,
    "payeeAddress" TEXT,
    "payeeTin" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "amountPHP" REAL NOT NULL,
    "orInvoiceNo" TEXT,
    "attachmentPath" TEXT,
    "deductibleFlag" BOOLEAN NOT NULL DEFAULT true,
    "importBatchId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Expense_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Filing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "form" TEXT NOT NULL,
    "taxableYear" INTEGER NOT NULL,
    "quarter" INTEGER,
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "dueDate" DATETIME NOT NULL,
    "filedAt" DATETIME,
    "taxDuePHP" REAL NOT NULL DEFAULT 0,
    "paymentRef" TEXT,
    "paymentChannel" TEXT,
    "trrcEmailPath" TEXT,
    "formCopyPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "surchargePHP" REAL NOT NULL DEFAULT 0,
    "interestPHP" REAL NOT NULL DEFAULT 0,
    "compromisePHP" REAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Deadline" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "dueDate" DATETIME NOT NULL,
    "filingId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "remindedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Deadline_filingId_fkey" FOREIGN KEY ("filingId") REFERENCES "Filing" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VaultDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "sha256" TEXT,
    "issuedAt" DATETIME,
    "expiresAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "importedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "filename" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "program" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "msc" REAL,
    "amountPHP" REAL NOT NULL,
    "paidAt" DATETIME,
    "paymentRef" TEXT,
    "prn" TEXT,
    "receiptPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "FxRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" DATETIME NOT NULL,
    "currency" TEXT NOT NULL,
    "rate" REAL NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'BSP',
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AdvisorArtifact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "filePath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "TaxpayerProfile_tin_key" ON "TaxpayerProfile"("tin");

-- CreateIndex
CREATE INDEX "Client_name_idx" ON "Client"("name");

-- CreateIndex
CREATE INDEX "Project_clientId_idx" ON "Project"("clientId");

-- CreateIndex
CREATE INDEX "Payment_receivedAt_idx" ON "Payment"("receivedAt");

-- CreateIndex
CREATE INDEX "Payment_clientId_idx" ON "Payment"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceInvoice_serial_key" ON "ServiceInvoice"("serial");

-- CreateIndex
CREATE INDEX "ServiceInvoice_status_idx" ON "ServiceInvoice"("status");

-- CreateIndex
CREATE INDEX "ServiceInvoice_issuedAt_idx" ON "ServiceInvoice"("issuedAt");

-- CreateIndex
CREATE INDEX "Expense_occurredAt_idx" ON "Expense"("occurredAt");

-- CreateIndex
CREATE INDEX "Expense_category_idx" ON "Expense"("category");

-- CreateIndex
CREATE UNIQUE INDEX "Filing_form_taxableYear_quarter_key" ON "Filing"("form", "taxableYear", "quarter");

-- CreateIndex
CREATE INDEX "Deadline_dueDate_idx" ON "Deadline"("dueDate");

-- CreateIndex
CREATE INDEX "Deadline_status_idx" ON "Deadline"("status");

-- CreateIndex
CREATE INDEX "VaultDocument_type_idx" ON "VaultDocument"("type");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_program_periodYear_periodMonth_key" ON "Contribution"("program", "periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "FxRate_date_currency_source_key" ON "FxRate"("date", "currency", "source");

-- CreateIndex
CREATE INDEX "AdvisorArtifact_kind_idx" ON "AdvisorArtifact"("kind");

-- CreateIndex
CREATE INDEX "AdvisorArtifact_createdAt_idx" ON "AdvisorArtifact"("createdAt");
