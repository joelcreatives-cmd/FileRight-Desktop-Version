import type { KbArticle } from "@/lib/advisor/types";

export const KB_ARTICLES: KbArticle[] = [
  {
    slug: "eight-percent-regime",
    title: "8% Flat Rate Income Tax Regime",
    summary: "How the 8% flat rate works, who qualifies, what it replaces, and when it stops applying.",
    tags: ["regime", "8pct", "1701q", "1701a", "train"],
    sections: [
      {
        heading: "What it is",
        body: "The 8% flat rate income tax option is an alternative income tax regime for self-employed individuals and professionals (SEIs) earning no more than ₱3,000,000 in gross receipts per year. It was introduced by the TRAIN Law (RA 10963), which amended NIRC §24(A)(2)(b).\n\nInstead of the graduated income tax table (0%–35%) plus the 3% Percentage Tax (2551Q), you pay a single flat tax of 8% on your gross receipts above ₱250,000. That's it — no itemized deductions, no OSD, no 2551Q filings.",
        cite: "NIRC §24(A)(2)(b) as amended by RA 10963 (TRAIN Law)",
      },
      {
        heading: "The math",
        body: "Annual income tax = max(0, Gross Receipts − ₱250,000) × 8%\n\nThe ₱250,000 allowance applies once per taxable year — it is not per quarter. It is not a deduction you prove with receipts; it's a fixed amount given in lieu of itemized deductions, OSD, and the basic personal exemption.\n\nQuarterly (1701Q): you compute on a year-to-date basis and pay the incremental amount each quarter. The first ₱250,000 of annual gross receipts is tax-free.",
        items: [
          "Q1 YTD gross ₱300k → tax = (300k − 250k) × 8% = ₱4,000",
          "Q2 YTD gross ₱500k → tax = (500k − 250k) × 8% − ₱4k already paid = ₱16,000",
          "Annual gross ₱419,635 → tax = (419,635 − 250,000) × 8% = ₱13,570.86",
        ],
        cite: "RR 8-2018 Implementing Rules; BIR RMC 50-2018",
      },
      {
        heading: "Who qualifies",
        body: "You qualify if you are:\n• A self-employed individual or professional (sole proprietor or freelancer), OR a mixed-income earner electing 8% only on the business/professional portion\n• Annual gross receipts are ≤ ₱3,000,000\n• Not VAT-registered (regardless of gross — VAT-registered taxpayers are disqualified)\n• Not a partner in a General Professional Partnership (GPP) — your distributive share is already net of cost, so 8% does not apply\n• Not subject to Other Percentage Tax other than NIRC §116 (e.g., amusement, franchise, or stock-transaction taxes disqualify you)\n• You elected the 8% option on or before the deadline for filing the Q1 1701Q (May 15)\n\nIMPORTANT for mixed-income earners: if you have both compensation AND self-employment income, you CAN elect 8% on your business/professional income, but the ₱250,000 deduction does NOT apply (it is absorbed by the graduated rates on your compensation). You pay 8% on every peso of self-employment gross.",
      },
      {
        heading: "What it replaces",
        body: "The 8% option is in lieu of:\n1. Graduated income tax (NIRC §24(A)(1))\n2. Percentage Tax at 3% (NIRC §116 / Form 2551Q)\n\nThis means once you elect 8%, you do NOT file 2551Q. The absence of Percentage Tax on your COR is normal — BIR Reminder #4 on the COR explains this explicitly.",
        callout: {
          type: "tip",
          text: "Your COR may show \"Percentage Tax: N/A\" — this is correct for 8% filers. Do not let anyone tell you to file 2551Q if you are on 8%.",
        },
      },
      {
        heading: "Annual election",
        body: "The 8% election is not permanent. You must confirm it each taxable year by checking the correct box on your first 1701Q (due May 15). If you miss that deadline or file a 2551Q for the year, BIR may treat you as having reverted to the graduated regime.",
        callout: {
          type: "warning",
          text: "Re-confirm your 8% election on every Q1 1701Q filing (May 15). The election window closes at the Q1 deadline.",
        },
      },
      {
        heading: "When the 8% option stops",
        body: "The 8% option is automatically revoked for a taxable year if your gross receipts exceed ₱3,000,000 at any point during the year. At that threshold:\n• You must register for VAT (file Form 1905 to add VAT as a tax type)\n• You revert to the graduated income tax from the quarter the threshold was exceeded\n• You lose the 8% option for the entire year (not just from that quarter)",
      },
    ],
  },

  {
    slug: "late-filing-penalties",
    title: "Late Filing Penalties",
    summary: "The three components of BIR late-filing penalties: surcharge, interest, and compromise — with the exact computation method.",
    tags: ["penalties", "surcharge", "interest", "compromise", "compliance"],
    sections: [
      {
        heading: "Overview",
        body: "Filing a BIR return after the due date — or failing to file at all — triggers three separate penalty components under the NIRC. They are computed independently and added to the basic tax due.",
        callout: {
          type: "warning",
          text: "Penalties accrue daily. Filing even one day late triggers the 25% surcharge — the daily interest adds on top. File immediately rather than waiting.",
        },
      },
      {
        heading: "1. Surcharge — 25% (NIRC §248)",
        body: "A one-time 25% of the basic tax due, charged for:\n• Late filing (any day after the due date)\n• Filing on time but paying late\n• Filing without payment when tax is due\n\nFor a zero-tax return (no-payment return filed late), the surcharge is zero — but a compromise penalty still applies.",
        cite: "NIRC §248(A)(1)",
      },
      {
        heading: "2. Interest — 12% per annum (NIRC §249) / 6% under EOPT for Micro taxpayers",
        body: "Interest is computed on the basic tax from the day after the due date to the date of actual payment:\n\nInterest = Basic Tax × 12% × (Days Late ÷ 365)\n\nThe 12% rate is double the BSP legal rate of 6%. Under EOPT (RR 6-2024), Micro and Small taxpayers — including every self-employed professional with gross sales ≤ ₱3M — pay only 6% per annum (50% reduction). The app applies this reduction by default.",
        cite: "NIRC §249 as amended by RA 10963 (TRAIN); RR 6-2024 implementing RA 11976 (EOPT)",
      },
      {
        heading: "3. Compromise penalty (RMO 7-2015 Annex A) — halved under EOPT",
        body: "A fixed penalty based on the amount of basic tax due. This is a negotiated penalty the BIR imposes for violations, separate from surcharge and interest. The schedule under RMO 7-2015 Annex A (full rate; Micro/Small taxpayers pay 50% under EOPT/RR 6-2024):",
        items: [
          "Basic tax < ₱5,000 → ₱1,000 (₱500 if Micro/Small)",
          "₱5,000 – ₱9,999 → ₱3,000 (₱1,500 if Micro/Small)",
          "₱10,000 – ₱19,999 → ₱5,000 (₱2,500 if Micro/Small)",
          "₱20,000 – ₱49,999 → ₱10,000 (₱5,000 if Micro/Small)",
          "₱50,000 – ₱99,999 → ₱15,000 (₱7,500 if Micro/Small)",
          "₱100,000 – ₱499,999 → ₱20,000 (₱10,000 if Micro/Small)",
          "No-payment return filed late → ₱1,000 (₱500 if Micro/Small)",
        ],
        cite: "BIR RMO 7-2015 Annex A; RR 6-2024 (EOPT) reduces these by 50% for Micro and Small taxpayers",
      },
      {
        heading: "How to resolve a late filing",
        body: "1. Compute your total due using the penalty calculator (Advisor → Late Filing Resolution wizard).\n2. Fill the return in eBIRForms, validate, and submit.\n3. Print the return and bring it along with the supporting invoices to RDO 003.\n4. Pay at the RDO cashier, or via GCash/LandBank LinkBiz if the amount qualifies for online payment.\n5. Get the Tax Return Receipt Confirmation and payment reference — store both in your Vault.",
        callout: {
          type: "info",
          text: "The BIR officer will compute the final amount. Your estimate may differ slightly. Always ask for an Assessment Notice before paying, so you can verify the breakdown.",
        },
      },
    ],
  },

  {
    slug: "deductibility-under-8pct",
    title: "Expense Deductibility Under the 8% Regime",
    summary: "Why individual expenses are not deductible under 8%, and when switching regimes is worth considering.",
    tags: ["expenses", "deductions", "8pct", "regime", "graduated"],
    sections: [
      {
        heading: "The short answer: no deductions",
        body: "Under the 8% flat rate regime, you cannot deduct any individual business expense from your gross receipts. Internet, software subscriptions, professional fees, equipment — none of these reduce your taxable amount.\n\nThe ₱250,000 annual allowance is the only reduction. It is given by law in lieu of:\n• Itemized deductions (NIRC §34)\n• Optional Standard Deduction (40% of gross)\n• Basic personal exemption\n\nYou do not need to document it with receipts — it is automatic.",
        cite: "NIRC §24(A)(2)(b); RR 8-2018 §3; BIR RMC 50-2018",
      },
      {
        heading: "Why you should still track expenses",
        body: "Even though expenses don't reduce your 8% tax bill, you should still record all legitimate business expenses in your Cash Disbursement Journal (CDJ) for three reasons:\n\n1. Audit trail: BIR auditors can request books and records for up to 10 years. Unexplained cash outflows without matching journal entries look suspicious.\n\n2. Regime comparison: If you switch to graduated + itemized in a future year, your detailed expense history helps justify the deductions.\n\n3. Cash flow management: Tracking outflows is basic financial hygiene regardless of tax treatment.",
        callout: {
          type: "tip",
          text: "Record all expenses in the CDJ. The deductibility column is informational — mark it \"N/A (8%)\" so future auditors understand your regime.",
        },
      },
      {
        heading: "When to consider switching regimes",
        body: "The 8% regime is almost always better when:\n• Your allowable expenses are less than ~30–35% of gross receipts\n• You prefer simplicity (one number, no itemization)\n• Your gross is below ₱800,000\n\nThe graduated + itemized regime can be better when:\n• You have high legitimate expenses (>35–40% of gross)\n• Your SSS/PhilHealth/Pag-IBIG contributions are significant relative to income\n\nRun the Regime Comparison wizard for your actual numbers.",
      },
    ],
  },

  {
    slug: "vat-threshold",
    title: "The ₱3M VAT Registration Threshold",
    summary: "What happens when gross receipts approach or exceed ₱3 million, and how to handle the transition.",
    tags: ["vat", "threshold", "3m", "registration", "compliance"],
    sections: [
      {
        heading: "The rule",
        body: "Under NIRC §109(1)(V) as amended by the TRAIN Law, self-employed individuals and professionals with annual gross receipts of ₱3,000,000 or less are exempt from VAT. Above that threshold, VAT registration becomes mandatory.\n\nFor 8% regime filers, the ₱3M ceiling has a double effect: it is both the VAT threshold and the ceiling for the 8% option. Exceeding ₱3M means:\n• You must register for VAT (12% VAT on services billed to Philippine clients)\n• You lose the 8% income tax option for the entire taxable year\n• You revert to graduated income tax from the quarter the threshold was crossed",
        cite: "NIRC §109(1)(V); NIRC §24(A)(2)(b); TRAIN Law RA 10963",
      },
      {
        heading: "What to do when approaching ₱2.5M",
        body: "Once your YTD gross exceeds ₱2,500,000, start preparing for a possible VAT switch:\n\n1. Review your pipeline — do you expect to cross ₱3M this year?\n2. If yes, file Form 1905 to add VAT as a tax type before you actually exceed the threshold\n3. Issue VAT invoices (or ORs with 12% VAT) from the registration effective date\n4. Start filing quarterly 2550Q (VAT) returns\n5. Your income tax reverts to graduated for the year — recalculate your quarterly payments\n\nDo not wait until you cross ₱3M — the penalty for late VAT registration is the same as for non-registration.",
        callout: {
          type: "warning",
          text: "The app surfaces a yellow warning at ₱2.5M and a red alert at ₱2.85M. Take the yellow warning seriously — VAT registration processing can take a few weeks.",
        },
      },
      {
        heading: "Foreign clients and VAT",
        body: "Services rendered to clients located outside the Philippines are generally zero-rated for VAT purposes (12% rate applies only to Philippine-sourced transactions). For freelancers serving foreign clients exclusively, becoming a VAT-registered entity means:\n• Filing 2550Q with zero-rated sales\n• Maintaining additional documentation (export service requirements)\n• Still paying income tax under the graduated regime (8% is no longer available)\n\nThe administrative burden increases significantly. Most freelancers with foreign clients find it worthwhile to stay below ₱3M to keep the 8% regime.",
        cite: "NIRC §108(B)(2) — Zero-rated VAT on services to non-residents",
      },
    ],
  },

  {
    slug: "service-invoice-rules",
    title: "Service Invoice Requirements (Post-EOPT)",
    summary: "What must appear on your non-VAT service invoices after RA 11976 replaced Official Receipts.",
    tags: ["invoice", "atp", "eopt", "books", "receipt"],
    sections: [
      {
        heading: "ORs are replaced by Service Invoices",
        body: "The Ease of Paying Taxes Act (RA 11976, effective January 22, 2024) repealed the Official Receipt (OR) requirement for self-employed professionals. Service Invoices (SIs) now serve as the primary accounting document for professional services rendered.\n\nYour current ATP (Authority to Print) covers Non-VAT Service Invoices, bound book format, serials 0001–0500.",
        cite: "RA 11976 — Ease of Paying Taxes Act; RR implementing RA 11976",
        callout: {
          type: "tip",
          text: "The ₱500 Annual Registration Fee (BIR Form 0605) was also abolished by RA 11976, effective January 22, 2024. Do not pay it.",
        },
      },
      {
        heading: "Required fields on every Service Invoice",
        items: [
          "Your registered trade name or business name",
          "Your TIN (from Settings)",
          "Your registered address",
          "\"NON-VAT\" notation (you are not VAT registered)",
          "Serial number from your ATP (0001–0500)",
          "Date of issuance",
          "Client's full name or business name",
          "Client's TIN (write \"N/A — Foreign\" or leave blank for overseas clients)",
          "Client's address",
          "Description of services rendered",
          "Amount in Philippine Peso (PHP)",
        ],
      },
      {
        heading: "For foreign clients",
        body: "Foreign clients do not have Philippine TINs. Write \"Foreign\" or \"N/A — Non-resident\" in the TIN field. Some clients (especially US-based) may give you a US EIN — note it as \"US EIN: XXXXXXXXX\" for reference, but it is not a Philippine TIN.",
        callout: {
          type: "info",
          text: "Even for USD or GBP-billed services, the Service Invoice amount should be in PHP at the BSP reference rate for the date the funds were received.",
        },
      },
      {
        heading: "Serial order and voiding",
        body: "Serials must be issued in strict ascending order — never skip numbers or issue out of sequence. If a serial is cancelled before delivery:\n1. Mark all three copies (if triplicate) as VOID in large letters\n2. Keep all copies in the bound book — do not destroy them\n3. Record the void in your cash receipts journal with a \"Void — [reason]\" notation\n4. The serial is consumed and cannot be reused",
      },
      {
        heading: "ATP renewal",
        body: "When your bound book is nearing exhaustion (70%+ used), apply for a new ATP at RDO 003. The process typically takes 60+ days. Apply early to avoid running out of invoices, which would prevent you from issuing valid SIs for new client payments.",
      },
    ],
  },

  {
    slug: "cor-correction",
    title: "Correcting the 8% Checkbox on Your COR (Form 1905)",
    summary: "Step-by-step guide to fixing the BIR COR data-entry error for the 8% income tax election.",
    tags: ["cor", "1905", "registration", "8pct", "election"],
    sections: [
      {
        heading: "The problem",
        body: "Your BIR Certificate of Registration (COR / Form 2303) shows \"AVAILED OF 8% INCOME TAX RATE OPTION?: No.\" This is a BIR data-entry error — you elected 8% on your original BIR Form 1901, but the encoder marked it incorrectly.\n\nUntil corrected, BIR's electronic records treat you as graduated + Percentage Tax liable, even though your actual election was 8%. This creates a mismatch that can cause problems during audit or when accessing eBIRForms pre-fill.",
        callout: {
          type: "warning",
          text: "Do not stop filing under 8% while the correction is pending. Continue to file 1701Q and 1701A using the 8% computation — this is consistent with your actual election.",
        },
      },
      {
        heading: "What Form 1905 is",
        body: "BIR Form 1905 (Application for Registration Information Update) is used to:\n• Correct errors in your COR\n• Update your address, contact information, or trade name\n• Add or remove tax types\n• Change your registered books of accounts\n\nFor the 8% checkbox correction, select \"Correction of Errors\" as the reason.",
      },
      {
        heading: "Documents to prepare",
        items: [
          "Completed BIR Form 1905 (downloadable from bir.gov.ph)",
          "Original stamped BIR Form 1901 showing your 8% election (the Yes tick)",
          "Current COR (Form 2303) — the one with the incorrect \"No\"",
          "Valid government-issued ID",
          "Letter explaining the error (optional but helpful — keep it brief and factual)",
        ],
      },
      {
        heading: "Filing procedure at RDO 003",
        items: [
          "Go to the BIR Revenue District Office No. 003, San Fernando, La Union",
          "Submit Form 1905 and supporting documents at the Registration Section",
          "Get a stamped acknowledgment copy — this is your proof of filing",
          "Follow up after 2–4 weeks for the reprinted corrected COR",
          "Store the stamped 1905 acknowledgment in your Vault immediately",
        ],
        callout: {
          type: "info",
          text: "Some RDOs also accept Form 1905 via ORUS (BIR Online Registration and Update System). Check if RDO 003 is ORUS-enabled before making the trip.",
        },
      },
      {
        heading: "While waiting for the corrected COR",
        body: "Continue to:\n1. File 1701Q and 1701A using the 8% regime computation\n2. Keep the stamped 1905 acknowledgment with your records — it supports your 8% position\n3. Do not file 2551Q (Percentage Tax) — you are on 8%, which is in lieu of PT\n\nOnce the corrected COR arrives, upload it to the Vault and mark the COR correction as complete in Settings.",
      },
    ],
  },
];

export function getArticle(slug: string): KbArticle | undefined {
  return KB_ARTICLES.find((a) => a.slug === slug);
}
