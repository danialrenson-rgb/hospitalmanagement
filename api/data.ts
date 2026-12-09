import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "../src/database.types";

export const config = { runtime: "edge" };

type ApiError = { status: number; message: string };

const jsonHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
};
const SERVER_OWNER_ID = "00000000-0000-0000-0000-000000000000";

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function apiError(status: number, message: string): ApiError {
  return { status, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isServerKey(value: string): boolean {
  if (value.startsWith("sb_secret_")) return true;
  const payload = value.split(".")[1];
  if (!payload) return false;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const decoded = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    const claims: unknown = JSON.parse(new TextDecoder().decode(decoded));
    return isRecord(claims) && claims.role === "service_role";
  } catch {
    return false;
  }
}

function requiredString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
  allowEmpty = false,
): string {
  const value = record[key];
  if (typeof value !== "string" || value.length > maxLength || (!allowEmpty && !value.trim())) {
    throw apiError(400, `Invalid ${key}.`);
  }
  return value;
}

function requiredNumber(
  record: Record<string, unknown>,
  key: string,
  minimum: number,
  maximum: number,
  integer = false,
): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum
    || (integer && !Number.isInteger(value))) {
    throw apiError(400, `Invalid ${key}.`);
  }
  return value;
}

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    const missing = [
      !url && "SUPABASE_URL",
      !serviceKey && "SUPABASE_SERVICE_ROLE_KEY",
    ].filter(Boolean);
    throw apiError(503, `Server-side Supabase credentials are missing: ${missing.join(", ")}.`);
  }
  if (!isServerKey(serviceKey)) {
    throw apiError(503, "A server-only Supabase service key is required.");
  }
  return createClient<Database>(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw apiError(415, "Send a JSON request body.");
  }

  let text: string;
  let value: unknown;
  try {
    text = await request.text();
  } catch {
    throw apiError(400, "Could not read the request body.");
  }
  if (text.length > 2_000_000) throw apiError(413, "Request body is too large.");
  try {
    value = JSON.parse(text);
  } catch {
    throw apiError(400, "Invalid JSON request body.");
  }
  if (!isRecord(value)) throw apiError(400, "Invalid request body.");
  return value;
}

function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    throw apiError(403, "Cross-origin requests are not allowed.");
  }
}

function validateLabItems(value: unknown): value is Json {
  return Array.isArray(value) && value.every((item) =>
    isRecord(item)
    && typeof item.name === "string"
    && item.name.length > 0
    && item.name.length <= 200
    && typeof item.rate === "number"
    && Number.isFinite(item.rate)
    && item.rate >= 0
    && typeof item.quantity === "number"
    && Number.isInteger(item.quantity)
    && item.quantity >= 1
    && item.quantity <= 1000,
  );
}

function databaseFailure(error: { code?: string | null }): never {
  const code = error.code ?? "unknown error";
  console.error("Protected Supabase database operation failed:", code);
  throw apiError(503, `The database operation failed (${code}). Check the Supabase schema and server configuration.`);
}

async function handleGet(request: Request): Promise<Response> {
  const action = new URL(request.url).searchParams.get("action");
  const client = getSupabaseClient();

  if (action === "health") {
    const checks = await Promise.all([
      client.from("patients").select("id").limit(0),
      client.from("lab_orders").select("invoice").limit(0),
      client.from("appointments").select("id").limit(0),
      client.from("doctors").select("id").limit(0),
      client.from("lab_services").select("id").limit(0),
      client.from("hospital_settings").select("user_id").limit(0),
      client.from("expenses").select("id").limit(0),
      client.from("bed_wards").select("id").limit(0),
    ]);
    const failedCheck = checks.find((check) => check.error);
    if (failedCheck?.error) databaseFailure(failedCheck.error);
    return respond({ status: "connected", message: "Protected Supabase database access is ready." });
  }

  if (action === "workspace") {
    const [patients, labOrders, appointments, doctors, labServices, expenses, bedWards] = await Promise.all([
      client.from("patients").select("*").order("created_at", { ascending: false }),
      client.from("lab_orders").select("*").order("created_at", { ascending: false }),
      client.from("appointments").select("*").order("visit_date", { ascending: false }).order("created_at", { ascending: false }),
      client.from("doctors").select("*").order("name"),
      client.from("lab_services").select("*").order("category").order("name"),
      client.from("expenses").select("*").order("spent_on", { ascending: false }).order("created_at", { ascending: false }),
      client.from("bed_wards").select("*").order("name"),
    ]);
    if (patients.error) databaseFailure(patients.error);
    if (labOrders.error) databaseFailure(labOrders.error);
    if (appointments.error) databaseFailure(appointments.error);
    if (doctors.error) databaseFailure(doctors.error);
    if (labServices.error) databaseFailure(labServices.error);
    if (expenses.error) databaseFailure(expenses.error);
    if (bedWards.error) databaseFailure(bedWards.error);
    return respond({
      patients: patients.data,
      labOrders: labOrders.data,
      appointments: appointments.data,
      doctors: doctors.data,
      labServices: labServices.data,
      expenses: expenses.data,
      bedWards: bedWards.data,
    });
  }

  if (action === "settings") {
    const { data, error } = await client
      .from("hospital_settings")
      .select("user_id, hospital_name, username, logo_data_url, updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) databaseFailure(error);
    return respond(data);
  }

  throw apiError(404, "Unknown API action.");
}

async function handlePost(request: Request): Promise<Response> {
  requireSameOrigin(request);
  const body = await parseBody(request);
  const action = body.action;
  if (typeof action !== "string") throw apiError(400, "Missing API action.");
  const client = getSupabaseClient();

  if (action === "create-lab-order") {
    if (!isRecord(body.order)) throw apiError(400, "Invalid lab order.");
    const order = body.order;
    const payment = requiredString(order, "payment", 20);
    const paymentMethod = requiredString(order, "paymentMethod", 30);
    const status = requiredString(order, "status", 30);
    const date = requiredString(order, "date", 10);
    const items = order.items;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)
      || (payment !== "Paid" && payment !== "Unpaid" && payment !== "Due")
      || (paymentMethod !== "Pay at reception" && paymentMethod !== "Cash"
        && paymentMethod !== "Credit card" && paymentMethod !== "Insurance / TPA")
      || (status !== "Pending" && status !== "Sample Collected" && status !== "Completed")
      || !validateLabItems(items)) {
      throw apiError(400, "Invalid lab order details.");
    }

    const { error } = await client.from("lab_orders").insert({
      owner_id: SERVER_OWNER_ID,
      invoice: requiredString(order, "invoice", 100),
      date,
      patient: requiredString(order, "patient", 200),
      phone: requiredString(order, "phone", 40),
      total: requiredNumber(order, "total", 0, 1_000_000_000),
      discount: requiredNumber(order, "discount", 0, 1_000_000_000),
      items,
      payment_method: paymentMethod,
      payment,
      status,
    });
    if (error) databaseFailure(error);
    return respond({ success: true }, 201);
  }

  if (action === "create-expense") {
    if (!isRecord(body.expense)) throw apiError(400, "Invalid expense.");
    const expense = body.expense;
    const spentOn = requiredString(expense, "spentOn", 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) throw apiError(400, "Invalid expense date.");
    const { data, error } = await client
      .from("expenses")
      .insert({
        description: requiredString(expense, "description", 300),
        category: requiredString(expense, "category", 100),
        amount: requiredNumber(expense, "amount", 0.01, 1_000_000_000),
        spent_on: spentOn,
      })
      .select("*")
      .single();
    if (error) databaseFailure(error);
    return respond(data, 201);
  }

  if (action === "delete-expense") {
    const id = requiredString(body, "id", 100);
    const { data, error } = await client.from("expenses").delete().eq("id", id).select("id").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Expense not found.");
    return respond({ success: true });
  }

  if (action === "save-bed-ward") {
    if (!isRecord(body.ward)) throw apiError(400, "Invalid ward.");
    const ward = body.ward;
    const name = requiredString(ward, "name", 120);
    const totalBeds = requiredNumber(ward, "totalBeds", 1, 100_000, true);
    const occupiedBeds = requiredNumber(ward, "occupiedBeds", 0, 100_000, true);
    if (occupiedBeds > totalBeds) throw apiError(400, "Occupied beds cannot exceed the ward capacity.");
    const values = {
        name,
        total_beds: totalBeds,
        occupied_beds: occupiedBeds,
        updated_at: new Date().toISOString(),
    };
    if (typeof ward.id === "string" && ward.id) {
      const { data, error } = await client
        .from("bed_wards")
        .update(values)
        .eq("id", requiredString(ward, "id", 100))
        .select("*")
        .maybeSingle();
      if (error) databaseFailure(error);
      if (!data) throw apiError(404, "Ward not found.");
      return respond(data);
    }

    const { data, error } = await client
      .from("bed_wards")
      .upsert(values, { onConflict: "name" })
      .select("*")
      .single();
    if (error) databaseFailure(error);
    return respond(data);
  }

  if (action === "delete-bed-ward") {
    const id = requiredString(body, "id", 100);
    const { data, error } = await client.from("bed_wards").delete().eq("id", id).select("id").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Ward not found.");
    return respond({ success: true });
  }

  if (action === "create-patient") {
    if (!isRecord(body.patient)) throw apiError(400, "Invalid patient.");
    const patient = body.patient;
    const status = requiredString(patient, "status", 30);
    if (status !== "In treatment" && status !== "Admitted" && status !== "Discharged" && status !== "Scheduled") {
      throw apiError(400, "Invalid patient status.");
    }

    const { error } = await client.from("patients").insert({
      owner_id: SERVER_OWNER_ID,
      id: requiredString(patient, "id", 100),
      name: requiredString(patient, "name", 200),
      age: requiredNumber(patient, "age", 0, 120, true),
      gender: requiredString(patient, "gender", 40),
      phone: requiredString(patient, "phone", 40),
      email: requiredString(patient, "email", 254, true),
      blood_group: requiredString(patient, "bloodGroup", 10),
      department: requiredString(patient, "department", 100),
      doctor: requiredString(patient, "doctor", 200),
      last_visit: requiredString(patient, "lastVisit", 40),
      status,
      diagnosis: requiredString(patient, "diagnosis", 500, true),
      allergies: requiredString(patient, "allergies", 500, true),
    });
    if (error) databaseFailure(error);
    return respond({ success: true }, 201);
  }

  if (action === "save-doctor") {
    if (!isRecord(body.doctor)) throw apiError(400, "Invalid doctor.");
    const doctor = body.doctor;
    const { error } = await client.from("doctors").upsert({
      id: requiredString(doctor, "id", 100),
      name: requiredString(doctor, "name", 200),
      specialty: requiredString(doctor, "specialty", 120),
      available: requiredString(doctor, "available", 200, true),
      consultation_fee: requiredNumber(doctor, "consultation_fee", 0, 1_000_000),
    }, { onConflict: "id" });
    if (error) databaseFailure(error);
    return respond({ success: true });
  }

  if (action === "delete-doctor") {
    const id = requiredString(body, "id", 100);
    const { data, error } = await client.from("doctors").delete().eq("id", id).select("id").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Doctor not found.");
    return respond({ success: true });
  }

  if (action === "save-lab-service") {
    if (!isRecord(body.service)) throw apiError(400, "Invalid lab service.");
    const service = body.service;
    const { error } = await client.from("lab_services").upsert({
      id: requiredString(service, "id", 100),
      name: requiredString(service, "name", 200),
      category: requiredString(service, "category", 100),
      rate: requiredNumber(service, "rate", 0, 1_000_000),
    }, { onConflict: "id" });
    if (error) databaseFailure(error);
    return respond({ success: true });
  }

  if (action === "delete-lab-service") {
    const id = requiredString(body, "id", 100);
    const { data, error } = await client.from("lab_services").delete().eq("id", id).select("id").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Lab service not found.");
    return respond({ success: true });
  }

  if (action === "create-appointment") {
    if (!isRecord(body.appointment)) throw apiError(400, "Invalid appointment.");
    const appointment = body.appointment;
    const visitDate = requiredString(appointment, "visitDate", 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) throw apiError(400, "Invalid visit date.");

    const { data, error } = await client
      .from("appointments")
      .insert({
        owner_id: SERVER_OWNER_ID,
        patient_name: requiredString(appointment, "patientName", 200),
        phone: requiredString(appointment, "phone", 40),
        age_years: requiredNumber(appointment, "ageYears", 0, 120, true),
        age_months: requiredNumber(appointment, "ageMonths", 0, 11, true),
        age_days: requiredNumber(appointment, "ageDays", 0, 30, true),
        gender: requiredString(appointment, "gender", 40),
        doctor: requiredString(appointment, "doctor", 200),
        visit_date: visitDate,
        consultation_type: requiredString(appointment, "consultationType", 100),
        fee: requiredNumber(appointment, "fee", 0, 1_000_000_000),
      })
      .select("*")
      .single();
    if (error) databaseFailure(error);
    return respond(data, 201);
  }

  if (action === "update-lab-order") {
    const invoice = requiredString(body, "invoice", 100);
    const field = requiredString(body, "field", 20);
    if (field !== "payment" && field !== "status") throw apiError(400, "Invalid lab order field.");

    const { data: matches, error: readError } = await client
      .from("lab_orders")
      .select("owner_id,status")
      .eq("invoice", invoice)
      .limit(2);
    if (readError) databaseFailure(readError);
    if (matches.length === 0) throw apiError(404, "Lab order not found.");
    if (matches.length > 1) throw apiError(409, "Invoice is not unique. Resolve duplicate invoices before updating.");
    const current = matches[0];

    const update = field === "payment"
      ? { payment: "Paid" as const }
      : { status: current.status === "Pending" ? "Sample Collected" as const : "Completed" as const };
    const updateQuery = client
      .from("lab_orders")
      .update(update)
      .eq("invoice", invoice);
    const scopedUpdate = current.owner_id === null
      ? updateQuery.is("owner_id", null)
      : updateQuery.eq("owner_id", current.owner_id);
    const { data, error } = await scopedUpdate.select("invoice").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Lab order not found.");
    return respond({ success: true });
  }

  if (action === "delete-patient") {
    const id = requiredString(body, "id", 100);
    const { data: matches, error: readError } = await client
      .from("patients")
      .select("owner_id")
      .eq("id", id)
      .limit(2);
    if (readError) databaseFailure(readError);
    if (matches.length === 0) throw apiError(404, "Patient not found.");
    if (matches.length > 1) throw apiError(409, "Patient identifier is not unique.");
    const deleteQuery = client
      .from("patients")
      .delete()
      .eq("id", id);
    const scopedDelete = matches[0].owner_id === null
      ? deleteQuery.is("owner_id", null)
      : deleteQuery.eq("owner_id", matches[0].owner_id);
    const { data, error } = await scopedDelete.select("id").maybeSingle();
    if (error) databaseFailure(error);
    if (!data) throw apiError(404, "Patient not found.");
    return respond({ success: true });
  }

  if (action === "save-settings") {
    if (!isRecord(body.settings)) throw apiError(400, "Invalid hospital settings.");
    const settings = body.settings;
    const { error } = await client.from("hospital_settings").upsert({
      user_id: SERVER_OWNER_ID,
      hospital_name: requiredString(settings, "hospitalName", 200),
      username: requiredString(settings, "username", 200),
      logo_data_url: requiredString(settings, "logoDataUrl", 1_500_000, true),
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) databaseFailure(error);
    return respond({ success: true });
  }

  throw apiError(404, "Unknown API action.");
}

export default async function handler(request: Request): Promise<Response> {
  try {
    if (request.method === "GET") return await handleGet(request);
    if (request.method === "POST") return await handlePost(request);
    return respond({ error: "Method not allowed." }, 405);
  } catch (error) {
    if (isRecord(error) && typeof error.status === "number" && typeof error.message === "string") {
      return respond({ error: error.message }, error.status);
    }
    console.error("Unexpected protected API error.");
    return respond({ error: "The server could not complete the request." }, 500);
  }
}
