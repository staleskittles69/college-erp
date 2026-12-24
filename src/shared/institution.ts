// What kind of institution this copy of the ERP is for. Set per deployment with
// NEXT_PUBLIC_INSTITUTION_TYPE ("college" or "school"); leaving it out means college.
// Safe for the browser and the Edge middleware: no database or Node-only imports.

export type InstitutionType = "college" | "school";

export function parseInstitutionType(value: string | undefined): InstitutionType {
  const type = value?.trim() || "college";
  if (type !== "college" && type !== "school") {
    throw new Error(`NEXT_PUBLIC_INSTITUTION_TYPE must be "college" or "school", not "${type}"`);
  }
  return type;
}

// Next only fills in NEXT_PUBLIC_ values in browser code when the full name is written out like this.
export const INSTITUTION_TYPE = parseInstitutionType(process.env.NEXT_PUBLIC_INSTITUTION_TYPE);
export const IS_SCHOOL = INSTITUTION_TYPE === "school";
