import { notFound } from "next/navigation";
import { AdmissionsPanel } from "@/components/admin/admissions/AdmissionsPanel";
import { IS_SCHOOL } from "@/shared/institution";

export default function AdmissionsPage() {
  if (!IS_SCHOOL) notFound();
  return <AdmissionsPanel />;
}
