import { notFound } from "next/navigation";
import { WIZARDS } from "@/lib/advisor/wizards";
import { getWizardRuntimeData } from "@/lib/advisor/checks";
import { WizardRunner } from "@/components/advisor/wizard-runner";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function WizardPage({ params }: Props) {
  const { id } = await params;

  if (!WIZARDS[id]) notFound();

  // Fetch any server-side runtime data (e.g., overdue filings for late-filing wizard)
  const runtimeData = await getWizardRuntimeData(id);

  return (
    <div className="py-4">
      <WizardRunner wizardId={id} runtimeData={runtimeData} />
    </div>
  );
}
