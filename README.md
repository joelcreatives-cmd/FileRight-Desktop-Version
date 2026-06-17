# FileRight

A CPA-grade compliance app for **self-employed Philippine professionals under the 8% income tax regime** (NIRC §24(A)(2)(b) / RR 8-2018). Built as a single-user local Next.js app.

> **Privacy note:** FileRight stores everything in a local SQLite file (`dev.db`) on the machine that runs it. Nothing is sent to a remote server.

## Features

### Tax computation engine
- **8% optional rate** on annual gross receipts ≤ ₱3M (NIRC §24(A)(2)(b))
- **Mixed-income branch** — drops the ₱250k allowance per RR 8-2018
- **CWT credit** — Creditable Withholding Tax from BIR Form 2307 reduces 1701Q tax payable
- **EOPT (RR 6-2024) penalty discount** for Micro/Small taxpayers: surcharge 25→10%, interest 12→6% p.a., compromise ½
- **Quarterly cumulation** with prior-quarter offsets, refundable-overpayment detection

### Filings
- **1701Q quarterly wizard** with field-by-field eBIRForms guide
- **1701A annual wizard** with reconciliation against Q1–Q3 + CWT
- **MyEG payment guide** — pre-computes Form Series / Form Type / Tax Type / Return Period so dropdowns can't be typo'd
- **eBIRForms walkthrough** with multi-channel payment instructions (GCash, Maya, LandBank, UnionBank, MyEG)
- Holiday-aware deadline roll (Philippines 2025–2027 calendar)
- **Period-ended filter** — hides deadlines for periods that haven't closed yet

### Records & books
- Service Invoice book (500 pre-printed slots, ATP-aware)
- Income, expenses, projects, clients
- **Annual & monthly bookkeeper PDFs** (IS, BS, Cash Flows, Changes in Equity, CRJ, CDJ, GL)
- **CWT (2307) ledger** with SAWT CSV export
- Contributions tracker (SSS, PhilHealth, Pag-IBIG with 2025 rates)
- Vault for COR, 1905, ATP, BoA stamps, payment receipts, contracts

### Advisor
- Proactive compliance checks (COR correction, BoA stamping, VAT threshold, election irrevocability)
- 8%-eligibility wizard (VAT-registered / GPP partner / OPT-non-§116 disqualifiers)
- Regime comparison (8% vs Graduated + OSD vs Graduated + Itemized)
- Late-filing penalty calculator
- Knowledge base articles with RR / RMO citations

### Data hygiene
- One-click JSON backup of every Prisma table
- Multi-step destructive **Reset** dialog (warning → backup ack → typed confirmation → optional re-seed)
- **Streamlined display mode** that auto-hides features irrelevant to the user's tax type

### Staying current (BIR rules registry)
- Every BIR value that changes over time — the 8% rate, ₱250k allowance, ₱3M VAT ceiling, surcharge/interest/compromise penalties, and the **Philippine holiday calendar (2025–2029)** — lives in one vetted registry (`lib/rules/`) instead of constants scattered across the code.
- The app runs **fully offline** on the rules **bundled** with it. It never scrapes BIR — tax rules aren't machine-readable, and a misparsed rule means a wrong filing.
- Updates arrive as a small, **human-curated JSON file** that you **sync** from a configured feed (`RULES_FEED_URL`) or **import** from disk (Settings → *BIR rules & updates*). Only public rule data comes *in*; your financial data never goes *out*.
- A **staleness notifier** surfaces how long since the rules were last vetted ("reviewed ~N months ago"), and synced **advisory notices** flag new RRs/RMCs right in the CPA Advisor — *flag-and-point-to-human*, never auto-apply.
- Imports are schema-validated (zod) before they're trusted, and a document older than the bundled one is rejected so a stale feed can't downgrade the app.

## Stack

- **Next.js 16** (App Router, Turbopack, RSC)
- **Prisma 7** with `@prisma/adapter-better-sqlite3` — local SQLite
- **TypeScript** end-to-end
- `@react-pdf/renderer` for bookkeeper PDFs
- `tesseract.js` for OCR on uploaded receipts
- `react-hook-form` + `zod/v4` validation
- `tailwindcss v4` + shadcn-style components on `@base-ui/react`

## Getting started

```bash
npm install
npx prisma db push          # create dev.db from schema
npm run seed                # populate with demo data
npm run dev                 # next dev on http://localhost:3000
```

Open Settings → Tax election flags and replace the placeholder profile with your actual COR data before logging real payments.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js dev server (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Production server |
| `npm run lint` | ESLint |
| `npm run seed` | Populate the DB with demo data |
| `npm run test` | Run tax-engine + BIR-rules + rules-registry tests |
| `npm run db:reset` | Wipe + re-migrate (destructive) |

### Keeping BIR rules current

FileRight computes with BIR rules vetted as of the `reviewedDate` shown in **Settings → BIR rules & updates**. To update them without shipping new code:

- **Import a file** — Settings → *Import rules file…* and pick a curated rules JSON. Works fully offline.
- **Sync from a feed** — set `RULES_FEED_URL` to a curated rules JSON URL, then click *Check for updates*.

The rules file is a human-vetted document (shape in `lib/rules/schema.ts`), **not** a scrape of BIR. Nothing is auto-applied from the internet beyond what a person has reviewed. To revert to what shipped with the app, use *Revert to bundled*.

## Roadmap

- [x] Updatable BIR rules registry — bundled defaults + optional curated feed/import, with a staleness notifier (`lib/rules/`)
- [ ] SAWT DAT format (eFPS Alphalist) export, not just CSV
- [ ] Automatic CWT carry-forward between 1701Q and 1701A
- [ ] Mobile-responsive layouts for the wizards
- [ ] Bundle a portable Node + launcher so non-technical recipients can run FileRight from a single zip

## Authoritative sources

The tax math and citations follow current BIR rules as of 2026:

- **RR 8-2018** — 8% optional rate, mixed-income treatment, disqualifications
- **RMO 23-2018** — Irrevocability of the 8% election for the taxable year
- **RR 6-2024 (EOPT / RA 11976)** — Reduced penalties for Micro & Small taxpayers
- **RMO 7-2015 Annex A** — Compromise penalty schedule
- **NIRC §24, §116, §248, §249** — Income tax rates, percentage tax, surcharge, interest
- **RA 11199** — SSS contribution schedule (effective 2025)
- **HDMF Circular 460 (Feb 2024)** — Pag-IBIG self-employed contribution

## License

Personal-use project. Not affiliated with the Bureau of Internal Revenue.

The numbers shown in the app are *estimates* — always cross-check with your CPA or a BIR officer before filing or paying.
