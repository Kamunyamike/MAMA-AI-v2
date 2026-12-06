import type { AnalysisResult, Capture, Category } from "./analysis";
import type { Phenotype, Standardized } from "./types-internal";

export type Role = "chw" | "clinician" | "admin" | "researcher";
export interface User { id: string; email: string; full_name: string; role: Role; facility_id: string | null; is_active: boolean; last_login?: string }
export interface Facility { id: string; name: string; county: string; level: number; has_ultrasound: boolean; mfl_code?: string }
export interface Patient {
  id: string; study_id: string; full_name: string; phone?: string | null; date_of_birth?: string | null; village?: string | null;
  county?: string | null; endemicity: "low" | "moderate" | "high"; gravidity: number; parity: number;
  hiv_status: "positive" | "negative" | "unknown"; previous_adverse_outcome: boolean; consent_given: boolean;
  facility_id: string; created_at: string; latest_risk?: Category | null; latest_probability?: number | null; latest_at?: string | null;
  _ph?: Phenotype | null; _story?: string; _age?: number; _example?: boolean;
}
export interface Visit {
  id: string; patient_id: string; performed_by_id: string; visit_date: string; setting: "home" | "facility";
  gestational_age_weeks?: number | null; hemoglobin_g_dl?: number | null; malaria_rdt: "positive" | "negative" | "not_done";
  fever_last_7d: boolean; iptp_doses: number; itn_use: boolean; muac_cm?: number | null; systolic_bp?: number | null;
  diastolic_bp?: number | null; fundal_height_cm?: number | null; notes?: string | null; client_uuid?: string | null; created_at: string;
}
export interface CaptureRecord extends Capture { id: string; png: string; quality: number; patientId: string; label: string; at: string; device_model: string }
export interface Scan {
  id: string; visit_id: string; patient_id: string; sha256: string; content_type: string; size_bytes: number; width?: number | null;
  height?: number | null; source: string; device_model?: string | null; depth_cm?: number | null; quality_score?: number | null;
  status: string; created_at: string; _capture?: CaptureRecord;
}
export interface Analysis {
  id: string; visit_id: string; patient_id: string; scan_id: string | null; created_by_id?: string; model_name: string; model_version: string;
  model_mode: string; probability: number; category: Category; recommendation_level: string; image_used: boolean;
  result: AnalysisResult; review_status: "pending" | "agree" | "disagree"; review_note?: string | null; created_at: string;
  _st?: Standardized; _mask?: Uint8Array;
}
export type ReferralStatus = "pending" | "acknowledged" | "in_transit" | "arrived" | "completed" | "cancelled";
export interface ReferralOutcome {
  simulated: boolean; seen_by: string; days_to_arrival: number; tests: string[]; findings: string[]; management: string[]; disposition: string;
}
export interface Referral {
  id: string; patient_id: string; analysis_id: string | null; created_by_id: string; from_facility_id: string | null; to_facility_id: string;
  urgency: "urgent" | "priority" | "routine"; status: ReferralStatus; reason: string; outcome_notes?: string | null; outcome?: ReferralOutcome | null;
  created_at: string; updated_at: string; patient_name?: string; patient_study_id?: string; to_facility_name?: string;
}
export interface AuditEntry { id: number; timestamp: string; user_id?: string | null; user_role?: string | null; action: string; resource_type?: string | null; resource_id?: string | null; detail?: Record<string, unknown> | null; prev_hash?: string; hash: string }
export interface ModelVersion { id: string; name: string; version: string; mode: string; status: "active" | "shadow" | "retired"; created_at: string; card?: Record<string, unknown> | null; metrics?: unknown }
export interface Dashboard { patients: number; visits: number; scans: number; analyses: number; risk_distribution: Record<string, number>; referrals_by_status: Record<string, number>; pending_reviews: number; model?: { mode: string; version: string } }
export interface History { patient: Patient; visits: { visit: Visit; scans: Scan[]; analyses: Analysis[] }[]; referrals: Referral[] }

/* ---------- research management ---------- */
export interface Study { id: string; code: string; title: string; status: "planning" | "approved" | "recruiting" | "closed"; target_enrolment: number; ethics_ref?: string | null; pi_name: string; sites: string[]; start_date?: string | null; created_at: string; enrolled?: number }
export interface Enrolment { id: string; study_id: string; patient_id: string; consent_version: string; status: "enrolled" | "withdrawn" | "completed" | "lost_to_follow_up"; enrolled_at: string; outcome_label?: string | null }
export interface DatasetEntry { id: string; name: string; source: string; url: string; modality: string; images?: number | null; records?: number | null; labels: string; licence: string; access: "open" | "registration" | "request" | "restricted"; rank: number; role: string; status: "candidate" | "approved" | "downloaded" | "in_use" | "rejected" }
export interface AnnotationTask { id: string; scan_id: string; patient_study_id?: string; task_type: "placenta_mask" | "quality_label" | "finding_label"; assignee?: string | null; status: "open" | "in_progress" | "submitted" | "adjudicated"; agreement?: number | null; created_at: string }
export interface ModelEvaluation { id: string; model_name: string; model_version: string; dataset: string; split: string; metrics: Record<string, number>; synthetic: boolean; created_at: string }
export interface AnalyticsSummary {
  weekly: { week: string; visits: number; scans: number; high: number; referrals: number }[];
  by_county: { county: string; patients: number; high_share: number }[];
  quality: number[]; funnel: { stage: string; count: number }[]; chw: { name: string; visits: number; scans: number; median_quality: number }[];
  risk_distribution: Record<string, number>; turnaround_hours_median: number | null; image_use_rate: number;
}
