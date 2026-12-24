"use client";

import { FormEvent, useState } from "react";
import { useDepartments } from "@/hooks/useDepartments";
import { classLabel, yearsOf } from "@/lib/academics";
import { RELATIONS, type Applicant, type ApplicantDetails } from "@/lib/admissions";
import { currentTerm, yearName } from "@/lib/terms";
import { TERMS } from "@/shared/institution";

export const inputClass = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50";
export const labelClass = "mb-1 block text-xs font-medium text-gray-600";

interface ApplicantFormProps {
  applicant?: Applicant;
  busy: boolean;
  onSave: (details: ApplicantDetails) => void;
  onCancel: () => void;
}

export function ApplicantForm({ applicant, busy, onSave, onCancel }: ApplicantFormProps) {
  const { departments } = useDepartments();
  const thisYear = currentTerm().academicYear;
  const [values, setValues] = useState({
    name: applicant?.name ?? "",
    dob: applicant?.dob ?? "",
    gender: applicant?.gender ?? "",
    branch: applicant?.branch ?? "",
    year: applicant ? String(applicant.year) : "",
    academicYear: String(applicant?.academicYear ?? thisYear + 1),
    previousSchool: applicant?.previousSchool ?? "",
    relation: applicant?.relation ?? RELATIONS[0],
    parentName: applicant?.parentName ?? "",
    parentPhone: applicant?.parentPhone ?? "",
    parentEmail: applicant?.parentEmail ?? "",
    address: applicant?.address ?? "",
  });
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => setValues((old) => ({ ...old, [key]: event.target.value }));
  const field = (key: "name" | "dob" | "previousSchool" | "parentName" | "parentPhone" | "parentEmail" | "address", label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`a-${key}`} className={labelClass}>{label}</label>
      <input id={`a-${key}`} value={values[key]} onChange={set(key)} className={inputClass} {...extra} />
    </div>
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ ...values, year: Number(values.year), academicYear: Number(values.academicYear) });
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {field("name", "Child's name", { required: true, maxLength: 100 })}
      {field("dob", "Date of birth", { type: "date" })}
      <div>
        <label htmlFor="a-gender" className={labelClass}>Gender</label>
        <select id="a-gender" value={values.gender} onChange={set("gender")} className={inputClass}>
          <option value="">Not given</option>
          {["Female", "Male", "Other"].map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="a-academicYear" className={labelClass}>Joining in</label>
        <select id="a-academicYear" value={values.academicYear} onChange={set("academicYear")} className={inputClass}>
          {[thisYear + 1, thisYear].map((year) => <option key={year} value={year}>{yearName(year)}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="a-branch" className={labelClass}>{TERMS.branch}</label>
        <select id="a-branch" required value={values.branch} onChange={(event) => setValues((old) => ({ ...old, branch: event.target.value, year: "" }))} className={inputClass}>
          <option value="">Select</option>
          {departments.map((department) => <option key={department.slug} value={department.name}>{department.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="a-year" className={labelClass}>{TERMS.year}</label>
        <select id="a-year" required disabled={!values.branch} value={values.year} onChange={set("year")} className={inputClass}>
          <option value="">Select</option>
          {values.branch && yearsOf(values.branch).map((year) => <option key={year} value={year}>{classLabel(year)}</option>)}
        </select>
      </div>
      {field("parentName", "Parent or guardian's name", { required: true, maxLength: 100 })}
      <div>
        <label htmlFor="a-relation" className={labelClass}>Relation</label>
        <select id="a-relation" value={values.relation} onChange={set("relation")} className={inputClass}>
          {RELATIONS.map((option) => <option key={option}>{option}</option>)}
        </select>
      </div>
      {field("parentPhone", "Phone", { required: true, type: "tel" })}
      {field("parentEmail", "Email (optional)", { type: "email" })}
      {field("previousSchool", "Previous school (optional)", { maxLength: 150 })}
      {field("address", "Address (optional)", { maxLength: 300 })}
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-50">{applicant ? "Save details" : "Add enquiry"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
      </div>
    </form>
  );
}
