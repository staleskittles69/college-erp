import { BYTE_ORDER_MARK } from "@/shared/csv";

export function csvResponse(csv: string, name: string): Response {
  return new Response(`${BYTE_ORDER_MARK}${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
