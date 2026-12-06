/** Seed content for demo mode. Patients are FICTIONAL. Dataset entries mirror the Dataset Assessment Report. */
import type { DatasetEntry, Facility, Study, User } from "./types";
import type { Phenotype } from "./ultrasound";

export const FACILITIES: Facility[] = [
  { id: "f1", name: "Kisumu County Referral Hospital", county: "Kisumu", level: 5, has_ultrasound: true, mfl_code: "DEMO-0001" },
  { id: "f2", name: "Ahero Sub-County Hospital", county: "Kisumu", level: 4, has_ultrasound: true, mfl_code: "DEMO-0002" },
  { id: "f3", name: "Rabuor Health Centre (demo)", county: "Kisumu", level: 3, has_ultrasound: false, mfl_code: "DEMO-0003" },
  { id: "f4", name: "Migori County Referral Hospital", county: "Migori", level: 5, has_ultrasound: true, mfl_code: "DEMO-0004" },
];

export const USERS: User[] = [
  { id: "u-chw", email: "chw@mama-ai.demo", full_name: "Achieng Otieno (CHP)", role: "chw", facility_id: "f3", is_active: true },
  { id: "u-clin", email: "clinician@mama-ai.demo", full_name: "Dr. Wanjiru Kamau", role: "clinician", facility_id: "f1", is_active: true },
  { id: "u-adm", email: "admin@mama-ai.demo", full_name: "System Administrator", role: "admin", facility_id: "f1", is_active: true },
  { id: "u-res", email: "researcher@mama-ai.demo", full_name: "Research Analyst", role: "researcher", facility_id: null, is_active: true },
];

export interface ExampleVisit {
  gestational_age_weeks: number; hemoglobin_g_dl: number; malaria_rdt: "positive" | "negative" | "not_done"; fever_last_7d: boolean;
  iptp_doses: number; itn_use: boolean; muac_cm: number; systolic_bp: number; diastolic_bp: number; fundal_height_cm: number;
}
export interface Example {
  full_name: string; age: number; gravidity: number; parity: number; county: string; village: string;
  endemicity: "low" | "moderate" | "high"; hiv_status: "positive" | "negative" | "unknown"; visit: ExampleVisit; ph: Phenotype; story: string;
}

export const EXAMPLES: Example[] = [
  { full_name: "Akinyi O. (example)", age: 17, gravidity: 1, parity: 0, county: "Kisumu", village: "Nyalenda", endemicity: "high", hiv_status: "negative",
    visit: { gestational_age_weeks: 29, hemoglobin_g_dl: 8.6, malaria_rdt: "positive", fever_last_7d: false, iptp_doses: 0, itn_use: false, muac_cm: 22.1, systolic_bp: 112, diastolic_bp: 70, fundal_height_cm: 24 },
    ph: { thickness_mm: 42, heterogeneity: 0.7, calcification_density: 1.2, lesion_burden: 0.12, seed: 201 }, story: "First pregnancy, no IPTp yet, positive RDT" },
  { full_name: "Mary W. (example)", age: 28, gravidity: 3, parity: 2, county: "Kisumu", village: "Ahero", endemicity: "moderate", hiv_status: "negative",
    visit: { gestational_age_weeks: 26, hemoglobin_g_dl: 12.1, malaria_rdt: "negative", fever_last_7d: false, iptp_doses: 2, itn_use: true, muac_cm: 25.8, systolic_bp: 116, diastolic_bp: 74, fundal_height_cm: 26 },
    ph: { thickness_mm: 26, heterogeneity: 0.25, calcification_density: 0.2, lesion_burden: 0.015, seed: 202 }, story: "Multigravida, protected (IPTp x2, ITN)" },
  { full_name: "Faith A. (example)", age: 22, gravidity: 2, parity: 1, county: "Migori", village: "Awendo", endemicity: "high", hiv_status: "positive",
    visit: { gestational_age_weeks: 31, hemoglobin_g_dl: 9.8, malaria_rdt: "negative", fever_last_7d: true, iptp_doses: 1, itn_use: true, muac_cm: 23.5, systolic_bp: 120, diastolic_bp: 78, fundal_height_cm: 28 },
    ph: { thickness_mm: 38, heterogeneity: 0.55, calcification_density: 0.8, lesion_burden: 0.08, seed: 203 }, story: "HIV-positive, recent fever, RDT negative" },
  { full_name: "Grace N. (example)", age: 34, gravidity: 4, parity: 3, county: "Kisumu", village: "Kombewa", endemicity: "moderate", hiv_status: "negative",
    visit: { gestational_age_weeks: 35, hemoglobin_g_dl: 11.4, malaria_rdt: "not_done", fever_last_7d: false, iptp_doses: 3, itn_use: true, muac_cm: 27.0, systolic_bp: 148, diastolic_bp: 94, fundal_height_cm: 34 },
    ph: { thickness_mm: 34, heterogeneity: 0.34, calcification_density: 0.6, lesion_burden: 0.02, seed: 204 }, story: "Raised blood pressure, otherwise low malaria risk" },
  { full_name: "Beatrice K. (example)", age: 19, gravidity: 1, parity: 0, county: "Migori", village: "Uriri", endemicity: "high", hiv_status: "unknown",
    visit: { gestational_age_weeks: 22, hemoglobin_g_dl: 6.7, malaria_rdt: "positive", fever_last_7d: true, iptp_doses: 0, itn_use: false, muac_cm: 21.4, systolic_bp: 104, diastolic_bp: 66, fundal_height_cm: 19 },
    ph: { thickness_mm: 33, heterogeneity: 0.75, calcification_density: 1.0, lesion_burden: 0.15, seed: 205 }, story: "Severe anaemia, febrile, positive RDT" },
  { full_name: "Joy M. (example)", age: 25, gravidity: 2, parity: 1, county: "Kisumu", village: "Rabuor", endemicity: "low", hiv_status: "negative",
    visit: { gestational_age_weeks: 20, hemoglobin_g_dl: 12.6, malaria_rdt: "negative", fever_last_7d: false, iptp_doses: 1, itn_use: true, muac_cm: 26.2, systolic_bp: 110, diastolic_bp: 70, fundal_height_cm: 20 },
    ph: { thickness_mm: 20, heterogeneity: 0.22, calcification_density: 0.1, lesion_burden: 0.01, seed: 206 }, story: "Routine visit, low risk" },
];

export const STUDIES: Study[] = [
  { id: "s1", code: "MAMA-PILOT-01", title: "Feasibility pilot: CHP handheld placental scanning with AI decision support", status: "planning", target_enrolment: 60,
    ethics_ref: "KEMRI/SERU (to be submitted)", pi_name: "KEMRI PI (to be confirmed)", sites: ["Kisumu", "Migori"], start_date: "2027-06-01", created_at: "2026-11-25T08:00:00Z" },
  { id: "s2", code: "MAMA-DX-02", title: "Prospective diagnostic-accuracy cohort: placental ultrasound + ANC data vs delivery histology", status: "planning", target_enrolment: 600,
    ethics_ref: null, pi_name: "KEMRI PI (to be confirmed)", sites: ["Kisumu", "Migori"], start_date: "2028-01-15", created_at: "2026-11-25T08:00:00Z" },
];

/** Ranked dataset registry, shared with the backend seed: datasets/registry.json (rank 1 = most suitable). */
import REGISTRY from "../../datasets/registry.json";
export const DATASETS: DatasetEntry[] = (REGISTRY as Omit<DatasetEntry, "id">[]).map((d, i) => ({ ...d, id: `d${i + 1}` }));
