// Shared by the admissions screens and server. No database imports.

export const OPEN_STATUSES = ["enquiry", "applied", "documents", "offered"] as const;
export const STATUS_LABELS = {
  enquiry: "Enquiry",
  applied: "Applied",
  documents: "Documents checked",
  offered: "Offered",
  admitted: "Admitted",
  declined: "Declined",
} as const;
export type ApplicantStatus = keyof typeof STATUS_LABELS;

export const ADMISSION_DOCUMENTS = ["Birth certificate", "Transfer certificate", "Previous report card", "Address proof", "Photographs"] as const;
export const RELATIONS = ["Father", "Mother", "Guardian"] as const;

export interface ApplicantDetails {
  name: string;
  dob: string;
  gender: string;
  branch: string;
  year: number;
  /** The school year they want to join, e.g. 2027 for 2027-28. */
  academicYear: number;
  previousSchool: string;
  relation: (typeof RELATIONS)[number];
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  address: string;
}

export interface Applicant extends ApplicantDetails {
  id: string;
  status: ApplicantStatus;
  documents: string[];
  notes: { text: string; by: string; at: string }[];
  createdAt: string;
  /** Set once admitted. */
  student: { userId: string; section: string } | null;
}
