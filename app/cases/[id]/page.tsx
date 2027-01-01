import { notFound } from "next/navigation";
import { AppError, type CaseView } from "../../../src/core/api";
import { getCaseService } from "../../../src/services";
import { pageAdmin } from "../../../src/web/page-guard";
import { AccessDenied } from "../../../src/web/ui/access-denied";
import { CaseScreen } from "../../../src/web/ui/case-screen";

export const metadata = { title: "Case" };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const { id } = await params;
  let view: CaseView;
  try {
    view = await getCaseService().get(decodeURIComponent(id));
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const exportMode = process.env.DATA_MODE !== "database" ? "fixture"
    : process.env.EVIDENCE_SIGNING_KEY?.trim() ? "signed" : "unsigned";
  return <CaseScreen key={view.id} initial={view} exportMode={exportMode} />;
}
