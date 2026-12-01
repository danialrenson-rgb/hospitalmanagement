import type { Database } from "./database.types";

type Tables = Database["public"]["Tables"];

export type WorkspaceRecords = {
  patients: Tables["patients"]["Row"][];
  labOrders: Tables["lab_orders"]["Row"][];
  appointments: Tables["appointments"]["Row"][];
  doctors: Tables["doctors"]["Row"][];
  labServices: Tables["lab_services"]["Row"][];
  expenses: Tables["expenses"]["Row"][];
  bedWards: Tables["bed_wards"]["Row"][];
};

export type HospitalSettingsRecord = Tables["hospital_settings"]["Row"];
export type SavedAppointment = Tables["appointments"]["Row"];
export type DoctorRecord = Tables["doctors"]["Row"];
export type LabServiceRecord = Tables["lab_services"]["Row"];
export type ExpenseRecord = Tables["expenses"]["Row"];
export type BedWardRecord = Tables["bed_wards"]["Row"];

export type DatabaseConnectionResult =
  | { status: "connected"; message: string }
  | { status: "disconnected"; message: string }
  | { status: "not_configured"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function requestApi<T>(action: string, payload?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/api/data?action=${encodeURIComponent(action)}`, {
    method: payload === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify({ ...payload, action }),
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error("The protected Supabase API is unavailable. Check Vercel access and deployment settings.");
  }

  const result: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(result) && typeof result.error === "string"
      ? result.error
      : `The protected Supabase API returned HTTP ${response.status}.`;
    throw new Error(message);
  }

  return result as T;
}

export function getWorkspaceRecords() {
  return requestApi<WorkspaceRecords>("workspace");
}

export function getHospitalSettings() {
  return requestApi<HospitalSettingsRecord | null>("settings");
}

export function postDatabaseAction<T>(action: string, payload: Record<string, unknown>) {
  return requestApi<T>(action, payload);
}

export async function checkDatabaseConnection(): Promise<DatabaseConnectionResult> {
  try {
    return await requestApi<DatabaseConnectionResult>("health");
  } catch (error) {
    console.error("Could not check the protected Supabase API:", error);
    return {
      status: "disconnected",
      message: error instanceof Error ? error.message : "Could not reach the protected Supabase API.",
    };
  }
}
