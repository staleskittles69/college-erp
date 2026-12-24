import { notFound } from "next/navigation";
import { IS_SCHOOL } from "@/shared/institution";
import YearEndPanel from "@/components/admin/YearEndPanel";

export default function YearEndPage() {
  if (!IS_SCHOOL) notFound();
  return <YearEndPanel />;
}
