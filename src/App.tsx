import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, ArrowDownRight, ArrowUpRight, BedDouble, Bell, CalendarDays, Check, Database,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Clock3,
  Download, Droplet, FlaskConical, HeartPulse, LayoutDashboard, Mail, Menu, RefreshCw,
  Moon, Phone, Plus, Search, Settings, ShieldCheck, Sun,
  Trash2, UserRound, Users, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import type { Json } from "./database.types";
import {
  checkDatabaseConnection, getHospitalSettings, getWorkspaceRecords, postDatabaseAction,
} from "./supabase";
import type {
  BedWardRecord, DoctorRecord, ExpenseRecord, LabServiceRecord, SavedAppointment,
} from "./supabase";

type Page = "Dashboard" | "Take New Appointment" | "Take Lab Order" | "Lab Order Records" | "Prescription" | "App Users" | "Master Data" | "Database Status" | "Patients & EMR" | "Doctor Scheduling" | "IPD & Bed Management" | "Billing & Invoicing" | "Pharmacy & Inventory" | "Reports & Analytics" | "Emergency & Casualty" | "Radiology & Imaging" | "Operation Theatre" | "Nurse Station" | "Blood Bank" | "Ambulance & Transport" | "HR & Payroll" | "Accounts & Finance" | "Notifications" | "Patient Portal" | "Queue Display" | "Audit & Security" | "Branches & Languages";
type LabStatus = "Pending" | "Sample Collected" | "Completed";
type PaymentStatus = "Paid" | "Unpaid" | "Due";
type LabPaymentMethod = "Pay at reception" | "Cash" | "Credit card" | "Insurance / TPA";
type LabOrderItem = { name: string; rate: number; quantity: number };

type HospitalSettings = {
  hospitalName: string;
  username: string;
  logoDataUrl: string;
};
function dateKey(value: string): string | null {
  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = isoDate
    ? new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]))
    : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getRevenueSeries(
  range: string,
  appointments: AppointmentRecord[],
  orders: LabOrder[],
): { day: string; revenue: number }[] {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDate = new Date(year, month, now.getDate());
  const buckets: { key: string; day: string }[] = [];

  if (range === "This year") {
    for (let monthIndex = 0; monthIndex < 12; monthIndex += 1) {
      const date = new Date(year, monthIndex, 1);
      buckets.push({
        key: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
        day: new Intl.DateTimeFormat("en-US", { month: "short" }).format(date),
      });
    }
  } else {
    let start: Date;
    let dayCount: number;
    if (range === "This month") {
      start = new Date(year, month, 1);
      dayCount = new Date(year, month + 1, 0).getDate();
    } else {
      const weekday = (todayDate.getDay() + 6) % 7;
      start = new Date(year, month, todayDate.getDate() - weekday);
      dayCount = 7;
    }
    for (let index = 0; index < dayCount; index += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      buckets.push({
        key: dateKey(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`) ?? "",
        day: range === "This week"
          ? new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date)
          : String(date.getDate()),
      });
    }
  }

  const totals = new Map(buckets.map((bucket) => [bucket.key, 0]));
  for (const appointment of appointments) {
    const key = dateKey(appointment.visitDate);
    if (!key) continue;
    const bucketKey = range === "This year" ? key.slice(0, 7) : key;
    if (totals.has(bucketKey)) totals.set(bucketKey, (totals.get(bucketKey) ?? 0) + appointment.fee);
  }
  for (const order of orders) {
    const key = dateKey(order.date);
    if (!key) continue;
    const bucketKey = range === "This year" ? key.slice(0, 7) : key;
    if (totals.has(bucketKey)) totals.set(bucketKey, (totals.get(bucketKey) ?? 0) + order.total);
  }
  return buckets.map(({ key, day }) => ({ day, revenue: totals.get(key) ?? 0 }));
}

const defaultHospitalSettings: HospitalSettings = {
  hospitalName: "Careflow Hospital",
  username: "danialrenson@gmail.com",
  logoDataUrl: "",
};

type LabOrder = {
  invoice: string;
  date: string;
  patient: string;
  phone: string;
  total: number;
  discount: number;
  items: LabOrderItem[];
  paymentMethod: LabPaymentMethod;
  payment: PaymentStatus;
  status: LabStatus;
};

type AppointmentRecord = {
  id: string;
  patientName: string;
  phone: string;
  ageYears: number;
  ageMonths: number;
  ageDays: number;
  gender: string;
  doctor: string;
  visitDate: string;
  consultationType: string;
  fee: number;
};

type PatientStatus = "In treatment" | "Admitted" | "Discharged" | "Scheduled";

type PatientRecord = {
  id: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  email: string;
  bloodGroup: string;
  department: string;
  doctor: string;
  lastVisit: string;
  status: PatientStatus;
  diagnosis: string;
  allergies: string;
};

const isLabStatus = (value: string): value is LabStatus =>
  value === "Pending" || value === "Sample Collected" || value === "Completed";
const isPaymentStatus = (value: string): value is PaymentStatus =>
  value === "Paid" || value === "Unpaid" || value === "Due";
const isLabPaymentMethod = (value: string): value is LabPaymentMethod =>
  value === "Pay at reception" || value === "Cash" || value === "Credit card" || value === "Insurance / TPA";
const isPatientStatus = (value: string): value is PatientStatus =>
  value === "In treatment" || value === "Admitted" || value === "Discharged" || value === "Scheduled";
const parseLabOrderItems = (value: Json): LabOrderItem[] => {
  if (!Array.isArray(value)) throw new Error("Lab order items must be stored as an array.");
  return value.map((item) => {
    if (!item || Array.isArray(item) || typeof item !== "object"
      || typeof item.name !== "string" || typeof item.rate !== "number" || typeof item.quantity !== "number") {
      throw new Error("A saved lab order contains an invalid test item.");
    }
    return { name: item.name, rate: item.rate, quantity: item.quantity };
  });
};

const formatSeedDate = (daysAgo: number) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

const navigation: { name: string; icon: typeof LayoutDashboard; items?: Page[] }[] = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Patients & EMR", icon: Users },
  { name: "Outdoor (OPD)", icon: CalendarDays, items: ["Take New Appointment", "Doctor Scheduling"] },
  { name: "Lab Module", icon: FlaskConical, items: ["Take Lab Order", "Lab Order Records"] },
  { name: "Master Data", icon: Settings },
  { name: "Database Status", icon: Database },
];

const today = new Date();
const todayInput = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const shortToday = new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric" }).format(today);
const money = (amount: number) => `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const getInitials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "AM";
const formatSelectedDate = (value: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date(`${value}T12:00:00`));

function App() {
  return <HospitalWorkspace />;
}

function HospitalWorkspace() {
  const [page, setPage] = useState<Page>("Dashboard");
  const [dark, setDark] = useState(true);
  const [selectedDate, setSelectedDate] = useState(todayInput);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [labServices, setLabServices] = useState<LabServiceRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [bedWards, setBedWards] = useState<BedWardRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  const [patientSaving, setPatientSaving] = useState(false);
  const [orderSaving, setOrderSaving] = useState(false);
  const [appointmentSaving, setAppointmentSaving] = useState(false);
  const [hospitalSettings, setHospitalSettings] = useState(defaultHospitalSettings);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [selectedRange, setSelectedRange] = useState("This week");

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }, []);

  useEffect(() => {
    let active = true;
    setPatients([]);
    setOrders([]);
    setAppointments([]);
    setExpenses([]);
    setBedWards([]);
    setRecordsLoading(true);
    setRecordsError("");
    void (async () => {
      try {
        const records = await getWorkspaceRecords();
        if (!active) return;

        setPatients(records.patients.map((record) => {
          if (!isPatientStatus(record.status)) throw new Error(`Unknown patient status: ${record.status}`);
          return {
            id: record.id,
            name: record.name,
            age: record.age,
            gender: record.gender,
            phone: record.phone,
            email: record.email,
            bloodGroup: record.blood_group,
            department: record.department,
            doctor: record.doctor,
            lastVisit: record.last_visit,
            status: record.status,
            diagnosis: record.diagnosis,
            allergies: record.allergies,
          };
        }));
        setOrders(records.labOrders.map((order) => {
          if (!isLabStatus(order.status) || !isPaymentStatus(order.payment) || !isLabPaymentMethod(order.payment_method)) {
            throw new Error(`Unknown status for lab order ${order.invoice}`);
          }
          return {
            invoice: order.invoice,
            date: order.date,
            patient: order.patient,
            phone: order.phone,
            total: Number(order.total),
            discount: Number(order.discount),
            items: parseLabOrderItems(order.items),
            paymentMethod: order.payment_method,
            payment: order.payment,
            status: order.status,
          };
        }));
        setAppointments(records.appointments.map((appointment) => ({
          id: appointment.id,
          patientName: appointment.patient_name,
          phone: appointment.phone,
          ageYears: appointment.age_years,
          ageMonths: appointment.age_months,
          ageDays: appointment.age_days,
          gender: appointment.gender,
          doctor: appointment.doctor,
          visitDate: appointment.visit_date,
          consultationType: appointment.consultation_type,
          fee: Number(appointment.fee),
        })));
        setDoctors(records.doctors);
        setLabServices(records.labServices);
        setExpenses(records.expenses);
        setBedWards(records.bedWards);
      } catch (error) {
        console.error("Could not load patient, lab, and appointment records from Supabase:", error);
        if (active) {
          setPatients([]);
          setOrders([]);
          setAppointments([]);
          setExpenses([]);
          setBedWards([]);
          setRecordsError("Could not load your saved patient, lab, appointment, dashboard, and catalog records. Apply all Supabase migrations and verify the server configuration.");
        }
      } finally {
        if (active) setRecordsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSettingsLoading(true);
    setSettingsError("");
    void (async () => {
      try {
        const data = await getHospitalSettings();
        if (active && data) {
          setHospitalSettings({
            hospitalName: data.hospital_name,
            username: data.username,
            logoDataUrl: data.logo_data_url,
          });
        } else if (active) {
          setHospitalSettings({
            ...defaultHospitalSettings,
            username: defaultHospitalSettings.username,
          });
        }
      } catch (error) {
        console.error("Could not load hospital settings from Supabase:", error);
        if (active) setSettingsError("Could not load your saved hospital settings. Check the database setup and try again.");
      } finally {
        if (active) setSettingsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);
  const changePage = (next: Page) => {
    setPage(next);
    setOpenMenu(null);
    setMobileNav(false);
    setSearch("");
  };
  const addOrder = async (order: LabOrder) => {
    setOrderSaving(true);
    setRecordsError("");
    try {
      await postDatabaseAction("create-lab-order", { order });
      setOrders((current) => [order, ...current]);
      showNotice("Lab order saved to Supabase.");
      changePage("Lab Order Records");
    } catch (error) {
      console.error("Could not save lab order to Supabase:", error);
      setRecordsError("Could not save this lab order to Supabase. Check your connection, table setup, and account permissions, then try again.");
    } finally {
      setOrderSaving(false);
    }
  };
  const addPatient = async (patient: PatientRecord) => {
    setPatientSaving(true);
    setRecordsError("");
    try {
      await postDatabaseAction("create-patient", { patient });
      setPatients((current) => [patient, ...current]);
      showNotice(`${patient.name} was saved to Supabase.`);
      return true;
    } catch (error) {
      console.error("Could not save patient to Supabase:", error);
      setRecordsError(error instanceof Error
        ? `Could not save patient: ${error.message}`
        : "Could not save patient to Supabase.");
      return false;
    } finally {
      setPatientSaving(false);
    }
  };
  const addAppointment = async (appointment: Omit<AppointmentRecord, "id">) => {
    setAppointmentSaving(true);
    setRecordsError("");
    try {
      const data = await postDatabaseAction<SavedAppointment>(
        "create-appointment",
        { appointment },
      );
      setAppointments((current) => [{
        ...appointment,
        id: data.id,
        patientName: data.patient_name,
        phone: data.phone,
        ageYears: data.age_years,
        ageMonths: data.age_months,
        ageDays: data.age_days,
        gender: data.gender,
        doctor: data.doctor,
        visitDate: data.visit_date,
        consultationType: data.consultation_type,
        fee: Number(data.fee),
      }, ...current]);
      showNotice("Appointment saved to Supabase.");
      changePage("Doctor Scheduling");
    } catch (error) {
      console.error("Could not save appointment to Supabase:", error);
      setRecordsError("Could not save this appointment to Supabase. Check your connection, table setup, and account permissions, then try again.");
    } finally {
      setAppointmentSaving(false);
    }
  };
  const updateOrder = async (invoice: string, field: "payment" | "status") => {
    const currentOrder = orders.find((order) => order.invoice === invoice);
    if (!currentOrder) return false;
    const updatedOrder = field === "payment"
      ? { ...currentOrder, payment: "Paid" as const }
      : { ...currentOrder, status: currentOrder.status === "Pending" ? "Sample Collected" as const : "Completed" as const };
    try {
      await postDatabaseAction("update-lab-order", { invoice, field });
      setRecordsError("");
    } catch (error) {
      console.error(`Could not update lab order ${invoice} in Supabase:`, error);
      setRecordsError(`Could not update lab order ${invoice} in Supabase. Check your connection and account permissions, then try again.`);
      return false;
    }
    setOrders((current) => current.map((order) => order.invoice === invoice ? updatedOrder : order));
    return true;
  };
  const deletePatient = async (patientId: string) => {
    const patient = patients.find((record) => record.id === patientId);
    if (!patient) return false;
    try {
      await postDatabaseAction("delete-patient", { id: patientId });
      setRecordsError("");
    } catch (error) {
      console.error(`Could not delete patient ${patientId} from Supabase:`, error);
      setRecordsError(`Could not delete ${patient.name} from Supabase. Check your connection and account permissions, then try again.`);
      return false;
    }
    setPatients((current) => current.filter((record) => record.id !== patientId));
    showNotice(`${patient.name} was deleted from Supabase.`);
    return true;
  };
  const saveDoctor = async (doctor: DoctorRecord) => {
    await postDatabaseAction("save-doctor", { doctor });
    setDoctors((current) => [...current.filter((item) => item.id !== doctor.id), doctor].sort((a, b) => a.name.localeCompare(b.name)));
  };
  const deleteDoctor = async (id: string) => {
    await postDatabaseAction("delete-doctor", { id });
    setDoctors((current) => current.filter((doctor) => doctor.id !== id));
  };
  const saveLabService = async (service: LabServiceRecord) => {
    await postDatabaseAction("save-lab-service", { service });
    setLabServices((current) => [...current.filter((item) => item.id !== service.id), service]
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)));
  };
  const deleteLabService = async (id: string) => {
    await postDatabaseAction("delete-lab-service", { id });
    setLabServices((current) => current.filter((service) => service.id !== id));
  };
  const addExpense = async (expense: Pick<ExpenseRecord, "description" | "category" | "amount" | "spent_on">) => {
    const savedExpense = await postDatabaseAction<ExpenseRecord>("create-expense", {
      expense: {
        ...expense,
        spentOn: expense.spent_on,
      },
    });
    setExpenses((current) => [savedExpense, ...current]);
    showNotice("Expense saved to Supabase.");
  };
  const deleteExpense = async (id: string) => {
    await postDatabaseAction("delete-expense", { id });
    setExpenses((current) => current.filter((expense) => expense.id !== id));
    showNotice("Expense deleted from Supabase.");
  };
  const saveBedWard = async (ward: Pick<BedWardRecord, "name" | "total_beds" | "occupied_beds"> & { id?: string }) => {
    const savedWard = await postDatabaseAction<BedWardRecord>("save-bed-ward", {
      ward: {
        ...(ward.id ? { id: ward.id } : {}),
        name: ward.name,
        totalBeds: ward.total_beds,
        occupiedBeds: ward.occupied_beds,
      },
    });
    setBedWards((current) => [...current.filter((item) => item.id !== savedWard.id), savedWard]
      .sort((a, b) => a.name.localeCompare(b.name)));
    showNotice("Ward capacity saved to Supabase.");
  };
  const deleteBedWard = async (id: string) => {
    await postDatabaseAction("delete-bed-ward", { id });
    setBedWards((current) => current.filter((ward) => ward.id !== id));
    showNotice("Ward removed from Supabase.");
  };
  const saveHospitalSettings = async (settings: HospitalSettings) => {
    setSettingsSaving(true);
    setSettingsError("");
    try {
      await postDatabaseAction("save-settings", { settings });
      setHospitalSettings(settings);
      showNotice("Hospital settings saved to Supabase.");
    } catch (error) {
      console.error("Could not save hospital settings to Supabase:", error);
      const message = error instanceof Error ? error.message : "Unknown error.";
      setSettingsError(`Could not save settings to Supabase: ${message}`);
    } finally {
      setSettingsSaving(false);
    }
  };

  return (
    <div className={`app-shell${dark ? " dark" : ""}`}>
      <aside className={`sidebar${mobileNav ? " nav-open" : ""}`}>
        <button className="brand" onClick={() => changePage("Dashboard")} aria-label={`${hospitalSettings.hospitalName} home`}>
          <span className="brand-mark">{hospitalSettings.logoDataUrl ? <img src={hospitalSettings.logoDataUrl} alt="" /> : <Activity size={20} strokeWidth={2.6} />}</span>
          <span className="brand-name">{hospitalSettings.hospitalName}</span>
        </button>
        <nav className="nav-wrap" aria-label="Main navigation">
          <span className="sidebar-label">WORKSPACE</span>
          <div className="nav-pills">
            {navigation.map((item) => {
              const active = item.name === "Dashboard" ? page === "Dashboard" : item.items?.includes(page) || item.name === page;
              return item.items ? (
                <div className="nav-dropdown" key={item.name}>
                  <button className={`nav-pill${active ? " active" : ""}`} onClick={() => setOpenMenu(openMenu === item.name ? null : item.name)} aria-expanded={openMenu === item.name}>
                    <item.icon size={18} /><span>{item.name}</span><ChevronDown size={15} className="nav-chevron" />
                  </button>
                  <AnimatePresence>
                    {openMenu === item.name && <motion.div className="dropdown-menu" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 7 }}>
                      {item.items.map((subitem) => <button key={subitem} onClick={() => changePage(subitem)} className={page === subitem ? "selected" : ""}>{subitem}</button>)}
                    </motion.div>}
                  </AnimatePresence>
                </div>
              ) : (
                <button key={item.name} className={`nav-pill${active ? " active" : ""}`} onClick={() => changePage(item.name as Page)}><item.icon size={18} /><span>{item.name}</span></button>
              );
            })}
          </div>
        </nav>
        <div className="sidebar-security"><ShieldCheck size={17} /><span><b>Protected workspace</b><small>Vercel access required</small></span><i /></div>
      </aside>

      <div className="app-workspace">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Toggle navigation" onClick={() => setMobileNav((value) => !value)}><Menu size={20} /></button>
          <div className="topbar-context"><span className="live-dot" /> {hospitalSettings.hospitalName}</div>
          <div className="topbar-actions">
            <label className="searchbox">
              <Search size={17} />
              <input aria-label="Search patients, invoices, or records" placeholder="Search patients, records..." value={search} onChange={(event) => setSearch(event.target.value)} />
              <kbd>⌘ K</kbd>
            </label>
            <button className="icon-button theme-toggle" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => setDark((value) => !value)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => showNotice("You're all caught up on notifications")}><Bell size={19} /><i /></button>
            <button className="icon-button" aria-label="Settings" onClick={() => changePage("Master Data")}><Settings size={19} /></button>
            <button className="profile-button" onClick={() => changePage("Master Data")}>
              <span className="avatar">{getInitials(hospitalSettings.username)}</span><span className="profile-copy"><b>{hospitalSettings.username}</b><small>Workspace</small></span><ChevronDown size={15} />
            </button>
          </div>
        </header>

        <section className="hero-head">
          <div className="hero-title">
            <span className="eyebrow"><span className="live-dot" /> HOSPITAL MANAGEMENT PLATFORM</span>
            <h1>{page === "Dashboard" ? `Good morning, ${hospitalSettings.username.trim().split(/\s+/)[0] || "there"}` : page}</h1>
            <p>{page === "Dashboard" ? "Here's what's happening at your hospital today." : pageDescription(page)}</p>
          </div>
          <div className="date-control">
            <button className="date-chip" aria-label={`Select date, currently ${formatSelectedDate(selectedDate)}`} aria-expanded={datePickerOpen} onClick={() => setDatePickerOpen((open) => !open)}><CalendarDays size={17} /><span>{formatSelectedDate(selectedDate)}</span><ChevronDown size={14} /></button>
            {datePickerOpen && <div className="date-picker-popover"><label htmlFor="dashboard-date">Select date</label><input id="dashboard-date" type="date" required value={selectedDate} onChange={(event) => { if (!event.target.value) return; setSelectedDate(event.target.value); setDatePickerOpen(false); }} /><button type="button" onClick={() => { setSelectedDate(todayInput); setDatePickerOpen(false); }}>Today</button></div>}
          </div>
        </section>

        <main className="main-content">
        <AnimatePresence mode="wait">
          <motion.div key={page} className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }}>
            {page === "Dashboard" && <DashboardPage range={selectedRange} setRange={setSelectedRange} changePage={changePage} orders={orders} patients={patients} appointments={appointments} expenses={expenses} bedWards={bedWards} onAddExpense={addExpense} onDeleteExpense={deleteExpense} onSaveBedWard={saveBedWard} onDeleteBedWard={deleteBedWard} loading={recordsLoading} error={recordsError} />}
            {page === "Patients & EMR" && <PatientDirectory patients={patients} doctors={doctors} onCreatePatient={addPatient} saving={patientSaving} onDeletePatient={deletePatient} onNewAppointment={() => changePage("Take New Appointment")} loading={recordsLoading} error={recordsError} />}
            {page === "Take New Appointment" && <AppointmentPage patients={patients} appointments={appointments} doctors={doctors} onSubmit={addAppointment} saving={appointmentSaving} loading={recordsLoading} error={recordsError} />}
            {page === "Doctor Scheduling" && <AppointmentRecordsPage appointments={appointments} loading={recordsLoading} error={recordsError} changePage={changePage} />}
            {page === "Take Lab Order" && <LabOrderPage patients={patients} services={labServices} onSubmit={addOrder} saving={orderSaving} loading={recordsLoading} error={recordsError} />}
            {page === "Lab Order Records" && <LabRecordsPage orders={orders} onUpdateOrder={updateOrder} search={search} setSearch={setSearch} showNotice={showNotice} changePage={changePage} loading={recordsLoading} error={recordsError} />}
            {page === "Master Data" && <>
              <HospitalSettingsPage settings={hospitalSettings} onSave={saveHospitalSettings} showNotice={showNotice} saving={settingsSaving} loading={settingsLoading} error={settingsError} />
              <WorkflowCatalogsPage doctors={doctors} services={labServices} onSaveDoctor={saveDoctor} onDeleteDoctor={deleteDoctor} onSaveService={saveLabService} onDeleteService={deleteLabService} />
            </>}
            {page === "Database Status" && <DatabaseStatusPage />}
            {!["Dashboard", "Patients & EMR", "Take New Appointment", "Doctor Scheduling", "Take Lab Order", "Lab Order Records", "Master Data", "Database Status"].includes(page) && <ModulePage page={page} changePage={changePage} showNotice={showNotice} />}
          </motion.div>
        </AnimatePresence>
        </main>
        <footer className="footer"><span>© {today.getFullYear()} {hospitalSettings.hospitalName}</span><span><ShieldCheck size={15} /> Patient, lab, and appointment records saved to Supabase</span><button onClick={() => showNotice("Help center is coming soon")}>Help center <CircleHelp size={15} /></button></footer>
      </div>
      <AnimatePresence>{notice && <motion.div className="toast" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 14 }}><span className="toast-check"><Check size={15} /></span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={15} /></button></motion.div>}</AnimatePresence>
    </div>
  );
}

function DatabaseStatusPage() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkDatabaseConnection>> | null>(null);
  const [checking, setChecking] = useState(true);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  const runCheck = useCallback(async () => {
    setChecking(true);
    const connectionResult = await checkDatabaseConnection();
    setResult(connectionResult);
    setCheckedAt(new Date());
    setChecking(false);
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const statusLabel = checking ? "Checking connection" : result?.status === "connected"
    ? "Supabase reachable"
    : result?.status === "not_configured"
      ? "Not configured"
      : "Not connected";

  return <div className="database-status-page">
    <div className="dashboard-heading">
      <div><h2>Database connection</h2><p>Check whether this app can reach your Supabase database.</p></div>
      <button className="button button-outline" onClick={() => void runCheck()} disabled={checking}>
        <RefreshCw size={16} className={checking ? "spin" : ""} /> {checking ? "Checking…" : "Check again"}
      </button>
    </div>
    <section className="panel database-status-panel">
      <div className={`database-status-indicator ${checking ? "checking" : result?.status ?? "disconnected"}`} aria-live="polite">
        <span className="database-status-icon">{checking ? <RefreshCw size={22} className="spin" /> : result?.status === "connected" ? <Check size={22} /> : <X size={22} />}</span>
        <div><h3>{statusLabel}</h3><p>{checking ? "Sending a safe connection check to Supabase…" : result?.message}</p></div>
      </div>
      <div className="database-status-details">
        <div><Database size={17} /><span><b>Service</b><small>Protected Supabase API</small></span></div>
        <div><ShieldCheck size={17} /><span><b>Data access</b><small>Server credentials and patient, appointment, lab, catalog, expense, and ward tables are checked.</small></span></div>
        {checkedAt && <div><RefreshCw size={17} /><span><b>Last checked</b><small>{checkedAt.toLocaleTimeString()}</small></span></div>}
      </div>
      <p className="database-status-note">This check verifies the protected API can access required Supabase tables without returning patient records. Vercel Deployment Protection must remain enabled for all deployments.</p>
    </section>
  </div>;
}

function pageDescription(page: Page) {
  const descriptions: Partial<Record<Page, string>> = {
    "Take New Appointment": "Schedule an outpatient visit and get your patient in front of the right specialist.",
    "Take Lab Order": "Create a diagnostic order and generate an invoice for your patient.",
    "Lab Order Records": "Track diagnostic orders, sample status, and outstanding payments.",
    "Prescription": "Create, review, and manage patient prescriptions.",
    "App Users": "Manage staff accounts, roles, and module permissions.",
    "Master Data": "Update your hospital name, administrator profile, and logo.",
    "Database Status": "Check the connection to your Supabase database.",
    "Patients & EMR": "Patient profiles, medical history, allergies, and visit timelines.",
    "Doctor Scheduling": "Review saved appointments and consultation details.",
    "IPD & Bed Management": "Manage admissions, ward capacity, transfers, and bed status.",
    "Billing & Invoicing": "Review hospital charges, payments, and outstanding balances.",
    "Pharmacy & Inventory": "Monitor medicines, stock levels, batches, and expiry dates.",
    "Reports & Analytics": "Explore operational and financial performance across your hospital.",
    "Emergency & Casualty": "Quickly register, triage, and coordinate emergency patients.",
    "Radiology & Imaging": "Schedule imaging, attach studies, and manage radiology reports.",
    "Operation Theatre": "Coordinate operating-room schedules, teams, and procedure notes.",
    "Nurse Station": "Track medication rounds, patient vitals, and nursing tasks.",
    "Blood Bank": "Monitor blood-group inventory, donor records, and transfusion requests.",
    "Ambulance & Transport": "Coordinate ambulance availability, dispatch, and patient transport.",
    "HR & Payroll": "Manage staff attendance, shifts, leave, and payroll records.",
    "Accounts & Finance": "Review ledgers, daily closing, expenses, and financial reports.",
    "Notifications": "Configure appointment, report-ready, and payment reminders.",
    "Patient Portal": "Give patients access to appointments, reports, prescriptions, and bills.",
    "Queue Display": "Show live token progress on waiting-room display screens.",
    "Audit & Security": "Review activity history, access controls, and security settings.",
    "Branches & Languages": "Configure hospital branches, localization, and print templates.",
  };
  return descriptions[page] ?? "Your hospital operations, all in one place.";
}

function SectionHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>;
}

function DashboardPage({
  range, setRange, changePage, orders, patients, appointments, expenses, bedWards,
  onAddExpense, onDeleteExpense, onSaveBedWard, onDeleteBedWard, loading, error,
}: {
  range: string;
  setRange: (value: string) => void;
  changePage: (page: Page) => void;
  orders: LabOrder[];
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  expenses: ExpenseRecord[];
  bedWards: BedWardRecord[];
  onAddExpense: (expense: Pick<ExpenseRecord, "description" | "category" | "amount" | "spent_on">) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onSaveBedWard: (ward: Pick<BedWardRecord, "name" | "total_beds" | "occupied_beds"> & { id?: string }) => Promise<void>;
  onDeleteBedWard: (id: string) => Promise<void>;
  loading: boolean;
  error: string;
}) {
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ description: "", category: "", amount: "", spentOn: todayInput });
  const [expenseSaving, setExpenseSaving] = useState(false);
  const [expenseError, setExpenseError] = useState("");
  const [wardForm, setWardForm] = useState({ id: "", name: "", totalBeds: "", occupiedBeds: "" });
  const [wardSaving, setWardSaving] = useState(false);
  const [wardError, setWardError] = useState("");
  const patientsToday = patients.filter((patient) => patient.lastVisit === shortToday).length;
  const admitted = patients.filter((patient) => patient.status === "Admitted").length;
  const inTreatment = patients.filter((patient) => patient.status === "In treatment").length;
  const collected = orders.filter((order) => order.payment === "Paid").reduce((sum, order) => sum + order.total, 0);
  const outstanding = orders.filter((order) => order.payment !== "Paid").reduce((sum, order) => sum + order.total, 0);
  const currentMonth = todayInput.slice(0, 7);
  const monthlyExpenses = expenses.filter((expense) => expense.spent_on.slice(0, 7) === currentMonth);
  const monthlyExpenseTotal = monthlyExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const totalBeds = bedWards.reduce((sum, ward) => sum + ward.total_beds, 0);
  const occupiedBeds = bedWards.reduce((sum, ward) => sum + ward.occupied_beds, 0);
  const dataUnavailable = loading || Boolean(error);
  const revenueData = getRevenueSeries(range, appointments, orders);
  const revenueTotal = revenueData.reduce((sum, item) => sum + item.revenue, 0);
  const todayKey = dateKey(todayInput);
  const flowData = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index);
    const key = dateKey(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
    return {
      day: new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date),
      patients: appointments.filter((appointment) => dateKey(appointment.visitDate) === key).length,
    };
  });
  const flowTotal = flowData.reduce((sum, item) => sum + item.patients, 0);
  const departmentCounts = new Map<string, number>();
  for (const patient of patients) {
    if (patient.status !== "In treatment") continue;
    const department = patient.department.trim() || "Unassigned";
    departmentCounts.set(department, (departmentCounts.get(department) ?? 0) + 1);
  }
  const departmentTotal = Array.from(departmentCounts.values()).reduce((sum, count) => sum + count, 0);
  const departmentColors = ["#72baff", "#cda4f5", "#7cdbc4", "#ffca86", "#f38f9e", "#8b9cf5"];
  const departmentData = Array.from(departmentCounts, ([name, count], index) => ({
    name,
    count,
    value: departmentTotal ? count / departmentTotal * 100 : 0,
    color: departmentColors[index % departmentColors.length],
  }));
  const todayOrders = orders.filter((order) => dateKey(order.date) === todayKey);
  const submitExpense = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setExpenseSaving(true);
    setExpenseError("");
    try {
      await onAddExpense({
        description: expenseForm.description.trim(),
        category: expenseForm.category.trim(),
        amount: Number(expenseForm.amount),
        spent_on: expenseForm.spentOn,
      });
      setExpenseForm({ description: "", category: "", amount: "", spentOn: todayInput });
      setShowExpenseForm(false);
    } catch (saveError) {
      console.error("Could not save dashboard expense:", saveError);
      setExpenseError(saveError instanceof Error ? saveError.message : "Could not save this expense.");
    } finally {
      setExpenseSaving(false);
    }
  };
  const removeExpense = async (expense: ExpenseRecord) => {
    if (!window.confirm(`Delete expense "${expense.description}"? This action cannot be undone.`)) return;
    setExpenseError("");
    try {
      await onDeleteExpense(expense.id);
    } catch (deleteError) {
      console.error("Could not delete dashboard expense:", deleteError);
      setExpenseError(deleteError instanceof Error ? deleteError.message : "Could not delete this expense.");
    }
  };
  const submitWard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWardSaving(true);
    setWardError("");
    try {
      await onSaveBedWard({
        ...(wardForm.id ? { id: wardForm.id } : {}),
        name: wardForm.name.trim(),
        total_beds: Number(wardForm.totalBeds),
        occupied_beds: Number(wardForm.occupiedBeds),
      });
      setWardForm({ id: "", name: "", totalBeds: "", occupiedBeds: "" });
    } catch (saveError) {
      console.error("Could not save ward capacity:", saveError);
      setWardError(saveError instanceof Error ? saveError.message : "Could not save ward capacity.");
    } finally {
      setWardSaving(false);
    }
  };
  const editWard = (ward: BedWardRecord) => setWardForm({
    id: ward.id,
    name: ward.name,
    totalBeds: String(ward.total_beds),
    occupiedBeds: String(ward.occupied_beds),
  });
  const removeWard = async (ward: BedWardRecord) => {
    if (!window.confirm(`Remove ${ward.name} from bed occupancy tracking?`)) return;
    setWardError("");
    try {
      await onDeleteBedWard(ward.id);
      if (wardForm.id === ward.id) setWardForm({ id: "", name: "", totalBeds: "", occupiedBeds: "" });
    } catch (deleteError) {
      console.error("Could not remove ward capacity:", deleteError);
      setWardError(deleteError instanceof Error ? deleteError.message : "Could not remove this ward.");
    }
  };
  return <>
    <div className="dashboard-heading">
      <div><h2>Overview</h2><p>A snapshot of your hospital's performance today.</p></div>
      <button className="button button-outline" onClick={() => window.print()}><Download size={16} /> Export report</button>
    </div>
    <div className="stats-grid">
      <StatCard title="Registered patients" value={dataUnavailable ? "—" : String(patients.length)} change={dataUnavailable ? "database unavailable" : "saved in Supabase"} trend="neutral" icon={<Users size={18} />} color="blue" detail={<><span>New today <b>{dataUnavailable ? "—" : patientsToday}</b></span><span>Admitted <b>{dataUnavailable ? "—" : admitted}</b></span><span>In treatment <b>{dataUnavailable ? "—" : inTreatment}</b></span></>} action={{ label: "View patient records", onClick: () => changePage("Patients & EMR") }} />
      <StatCard title="Lab collected" value={dataUnavailable ? "—" : money(collected)} change={dataUnavailable ? "database unavailable" : `${orders.filter((order) => order.payment === "Paid").length} paid orders`} trend="neutral" icon={<Wallet size={18} />} color="purple" detail={<><span>Lab orders <b>{dataUnavailable ? "—" : orders.length}</b></span><span>Paid orders <b>{dataUnavailable ? "—" : orders.filter((order) => order.payment === "Paid").length}</b></span><span>Collected <b>{dataUnavailable ? "—" : money(collected)}</b></span></>} />
      <StatCard title="Expenses this month" value={dataUnavailable ? "—" : money(monthlyExpenseTotal)} change={dataUnavailable ? "database unavailable" : `${monthlyExpenses.length} saved records`} trend="neutral" icon={<Activity size={18} />} color="orange" detail={<><span>Month <b>{new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(today)}</b></span><span>Records <b>{dataUnavailable ? "—" : monthlyExpenses.length}</b></span><span>Saved in <b>Supabase</b></span></>} action={{ label: showExpenseForm ? "Close expense form" : "Add expense", onClick: () => setShowExpenseForm((visible) => !visible) }} />
      <StatCard title="Lab balance due" value={dataUnavailable ? "—" : money(outstanding)} change={dataUnavailable ? "database unavailable" : `${orders.filter((order) => order.payment !== "Paid").length} unpaid orders`} trend="neutral" icon={<ClipboardList size={18} />} color="rose" detail={<><span>Outstanding orders <b>{dataUnavailable ? "—" : orders.filter((order) => order.payment !== "Paid").length}</b></span><span>Paid orders <b>{dataUnavailable ? "—" : orders.filter((order) => order.payment === "Paid").length}</b></span><span>Outstanding <b>{dataUnavailable ? "—" : money(outstanding)}</b></span></>} />
    </div>
    <div className="dashboard-charts">
      <section className="panel chart-panel revenue-panel">
        <div className="panel-heading"><div><h3>Recorded charges</h3><p>Appointment fees and lab-order totals by date</p></div><select value={range} onChange={(event) => setRange(event.target.value)} aria-label="Chart date range"><option>This week</option><option>This month</option><option>This year</option></select></div>
        <div className="chart-legend"><span><i className="legend-blue" /> Charges</span><strong>{loading ? "—" : money(revenueTotal)} <small>selected period</small></strong></div>
        <div className="chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={revenueData} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}><defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#74baff" stopOpacity={0.2} /><stop offset="95%" stopColor="#74baff" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} dy={8} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} tickFormatter={(value: number) => value >= 1000 ? `$${(value / 1000).toFixed(1)}k` : `$${value}`} /><Tooltip formatter={(value) => money(Number(value))} contentStyle={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--card)", fontFamily: "Urbanist" }} /><Area type="monotone" dataKey="revenue" stroke="#6ab8ff" strokeWidth={2.5} fill="url(#revenueFill)" /></AreaChart></ResponsiveContainer></div>
      </section>
      <section className="panel chart-panel patient-panel">
        <div className="panel-heading"><div><h3>Appointments</h3><p>Scheduled visits over the last 7 days</p></div><button className="text-button" onClick={() => changePage("Doctor Scheduling")}>View all <ChevronRight size={15} /></button></div>
        <div className="flow-summary"><b>{loading ? "—" : flowTotal}</b><span>appointments this week</span></div>
        <div className="chart-area small-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={flowData} margin={{ top: 10, right: 3, left: -26, bottom: 0 }}><defs><linearGradient id="flowFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a5d6ff" stopOpacity={0.36} /><stop offset="100%" stopColor="#a5d6ff" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} dy={8} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 10 }} /><Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--card)", fontFamily: "Urbanist" }} /><Area type="monotone" dataKey="patients" name="Appointments" stroke="#6ab8ff" strokeWidth={2.5} fill="url(#flowFill)" /></AreaChart></ResponsiveContainer></div>
      </section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel departments-panel">
        <div className="panel-heading"><div><h3>Department load</h3><p>Patients currently in treatment</p></div><button className="text-button" onClick={() => changePage("Patients & EMR")}>View patients <ChevronRight size={15} /></button></div>
        <div className="department-content"><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={departmentData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={66} paddingAngle={4} stroke="none">{departmentData.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} contentStyle={{ borderRadius: 10, border: "1px solid var(--line)", background: "var(--card)", fontFamily: "Urbanist" }} /></PieChart></ResponsiveContainer><div className="donut-center"><b>{loading ? "—" : departmentTotal}</b><small>patients</small></div></div><div className="department-legend">{departmentData.length > 0 ? departmentData.map((item) => <div key={item.name}><span><i style={{ background: item.color }} />{item.name}</span><b>{item.count} ({Math.round(item.value)}%)</b></div>) : <div className="dashboard-data-empty">No patients currently in treatment.</div>}</div></div>
      </section>
      <section className="panel beds-panel">
        <div className="panel-heading"><div><h3>Bed occupancy</h3><p>Live ward availability</p></div><BedDouble size={18} className="heading-icon" /></div>
        <div className="bed-occupancy-summary"><b>{dataUnavailable ? "—" : occupiedBeds}<small> / {dataUnavailable ? "—" : totalBeds} occupied</small></b><span>{dataUnavailable ? "Database unavailable" : `${Math.max(0, totalBeds - occupiedBeds)} available`}</span></div>
        {!dataUnavailable && bedWards.length === 0 && <div className="dashboard-data-empty">Add ward capacity to start tracking occupancy.</div>}
        <div className="bed-ward-list">{bedWards.map((ward) => <div className="bed-ward-row" key={ward.id}><span><b>{ward.name}</b><small>{ward.occupied_beds} occupied · {ward.total_beds} total</small></span><div><button type="button" className="text-button" onClick={() => editWard(ward)}>Edit</button><button type="button" className="text-button" onClick={() => void removeWard(ward)}>Remove</button></div></div>)}</div>
        {wardError && <p className="settings-error" role="alert">{wardError}</p>}
        <form className="bed-ward-form" onSubmit={(event) => void submitWard(event)}>
          <label className="field"><span>Ward name</span><input required maxLength={120} value={wardForm.name} onChange={(event) => setWardForm({ ...wardForm, name: event.target.value })} /></label>
          <div className="form-grid">
            <label className="field"><span>Total beds</span><input type="number" required min={1} max={100000} step={1} value={wardForm.totalBeds} onChange={(event) => setWardForm({ ...wardForm, totalBeds: event.target.value })} /></label>
            <label className="field"><span>Occupied</span><input type="number" required min={0} max={Number(wardForm.totalBeds) || 100000} step={1} value={wardForm.occupiedBeds} onChange={(event) => setWardForm({ ...wardForm, occupiedBeds: event.target.value })} /></label>
          </div>
          <div className="form-actions"><button type="button" className="button button-outline" disabled={wardSaving || !wardForm.id} onClick={() => setWardForm({ id: "", name: "", totalBeds: "", occupiedBeds: "" })}>Cancel edit</button><button type="submit" className="button button-outline" disabled={wardSaving}>{wardSaving ? "Saving…" : "Save ward"}</button></div>
        </form>
      </section>
      <section className="panel lab-summary-panel">
        <div className="panel-heading"><div><h3>Lab orders today</h3><p>Order status from Supabase</p></div><button className="text-button" onClick={() => changePage("Lab Order Records")}>View all <ChevronRight size={15} /></button></div>
        <div className="lab-status-list"><div><span className="status-icon pending"><Clock3 size={15} /></span><span>Pending</span><b>{todayOrders.filter((order) => order.status === "Pending").length}</b></div><div><span className="status-icon collected"><FlaskConical size={15} /></span><span>Sample collected</span><b>{todayOrders.filter((order) => order.status === "Sample Collected").length}</b></div><div><span className="status-icon complete"><Check size={15} /></span><span>Completed</span><b>{todayOrders.filter((order) => order.status === "Completed").length}</b></div></div>
        <button className="button button-light full-button" onClick={() => changePage("Take Lab Order")}><Plus size={16} /> Create lab order</button>
      </section>
    </div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    <section className="panel expense-records-panel">
      <div className="panel-heading"><div><h3>Recent expenses</h3><p>Expense records saved to Supabase</p></div><button className="text-button" onClick={() => setShowExpenseForm((visible) => !visible)}>{showExpenseForm ? "Cancel" : "Add expense"} <Plus size={15} /></button></div>
      {expenseError && <p className="settings-error" role="alert">{expenseError}</p>}
      {showExpenseForm && <form className="expense-entry-form" onSubmit={(event) => void submitExpense(event)}>
        <label className="field"><span>Description</span><input required maxLength={300} value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} /></label>
        <label className="field"><span>Category</span><input required maxLength={100} value={expenseForm.category} onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })} placeholder="Supplies, utilities, payroll…" /></label>
        <label className="field"><span>Amount</span><input type="number" required min={0.01} max={1000000000} step="0.01" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} /></label>
        <label className="field"><span>Date</span><input type="date" required value={expenseForm.spentOn} onChange={(event) => setExpenseForm({ ...expenseForm, spentOn: event.target.value })} /></label>
        <button type="submit" className="button button-primary" disabled={expenseSaving}>{expenseSaving ? "Saving…" : "Save expense"}</button>
      </form>}
      <div className="expense-record-list">{expenses.slice(0, 5).map((expense) => <div className="expense-record-row" key={expense.id}><span><b>{expense.description}</b><small>{expense.category} · {expense.spent_on}</small></span><b>{money(Number(expense.amount))}</b><button type="button" className="text-button" onClick={() => void removeExpense(expense)} aria-label={`Delete ${expense.description}`}>Remove</button></div>)}{loading && <div className="dashboard-data-empty">Loading saved expenses…</div>}{!loading && !error && expenses.length === 0 && <div className="dashboard-data-empty">No expenses recorded yet.</div>}</div>
    </section>
    <div className="quick-actions"><span>Quick actions</span><button onClick={() => changePage("Take New Appointment")}><CalendarDays size={15} /> New appointment</button><button onClick={() => changePage("Take Lab Order")}><FlaskConical size={15} /> Take lab order</button><button onClick={() => changePage("Patients & EMR")}><Users size={15} /> Browse patients</button></div>
  </>;
}

function StatCard({ title, value, change, trend, icon, color, detail, action }: { title: string; value: string; change: string; trend: "up" | "down" | "neutral"; icon: React.ReactNode; color: string; detail: React.ReactNode; action?: { label: string; onClick: () => void } }) {
  return <motion.section className="panel stat-card" whileHover={{ y: -2 }} transition={{ duration: 0.18 }}>
    <div className="stat-top"><span className={`stat-icon ${color}`}>{icon}</span><span className={`trend ${trend}`}>{trend === "up" ? <ArrowUpRight size={13} /> : trend === "down" ? <ArrowDownRight size={13} /> : null}{change}</span></div>
    <div className="stat-value">{value}</div><div className="stat-title">{title}</div>
    <div className="stat-details">{detail}</div>
    {action && <button className="stat-action" onClick={action.onClick}>{action.label}<ChevronRight size={13} /></button>}
  </motion.section>;
}

function PatientDirectory({ patients, doctors, onCreatePatient, saving, onDeletePatient, onNewAppointment, loading, error }: {
  patients: PatientRecord[];
  doctors: DoctorRecord[];
  onCreatePatient: (patient: PatientRecord) => Promise<boolean>;
  saving: boolean;
  onDeletePatient: (patientId: string) => Promise<boolean>;
  onNewAppointment: () => void;
  loading: boolean;
  error: string;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All patients");
  const [selectedId, setSelectedId] = useState(patients[0]?.id ?? "");
  const [showRegistration, setShowRegistration] = useState(false);
  const [patientForm, setPatientForm] = useState({
    name: "",
    age: "",
    gender: "",
    phone: "",
    email: "",
    bloodGroup: "",
    department: "",
    doctor: "",
    status: "Scheduled" as PatientStatus,
    diagnosis: "",
    allergies: "",
  });
  const [deleting, setDeleting] = useState(false);
  const seenToday = patients.filter((patient) => patient.lastVisit === formatSeedDate(0)).length;
  const admitted = patients.filter((patient) => patient.status === "Admitted").length;
  const inTreatment = patients.filter((patient) => patient.status === "In treatment").length;
  const filteredPatients = patients.filter((patient) => {
    const matchesQuery = `${patient.id} ${patient.name} ${patient.phone} ${patient.department}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (statusFilter === "All patients" || patient.status === statusFilter);
  });
  const selectedPatient = filteredPatients.find((patient) => patient.id === selectedId) ?? filteredPatients[0];
  const deleteSelectedPatient = async () => {
    if (!selectedPatient || deleting) return;
    const confirmed = window.confirm(`Delete ${selectedPatient.name} (${selectedPatient.id})? This action cannot be undone.`);
    if (!confirmed) return;
    setDeleting(true);
    try {
      await onDeletePatient(selectedPatient.id);
    } finally {
      setDeleting(false);
    }
  };
  const registerPatient = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const patient: PatientRecord = {
      ...patientForm,
      id: `PT-${crypto.randomUUID()}`,
      age: Number(patientForm.age),
      lastVisit: formatSeedDate(0),
    };
    if (await onCreatePatient(patient)) {
      setSelectedId(patient.id);
      setQuery("");
      setStatusFilter("All patients");
      setPatientForm({
        name: "",
        age: "",
        gender: "",
        phone: "",
        email: "",
        bloodGroup: "",
        department: "",
        doctor: "",
        status: "Scheduled",
        diagnosis: "",
        allergies: "",
      });
      setShowRegistration(false);
    }
  };

  return <div className="patient-directory">
    <div className="dashboard-heading">
      <div><h2>Patient directory</h2><p>Search patient records and review their care details.</p></div>
      <div className="patient-actions">
        <button className="button button-outline" onClick={() => setShowRegistration((visible) => !visible)}><Plus size={16} /> Register patient</button>
        <button className="button button-primary" onClick={onNewAppointment}><Plus size={16} /> New appointment</button>
      </div>
    </div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    {showRegistration && <form className="panel patient-registration" onSubmit={(event) => void registerPatient(event)}>
      <div className="form-section-title"><span className="step-number">+</span><div><h3>Register a patient</h3><p>Patient details are stored securely in your Supabase database.</p></div></div>
      <div className="form-grid">
        <label className="field"><span>Full name <b className="required">*</b></span><input required maxLength={200} value={patientForm.name} onChange={(event) => setPatientForm({ ...patientForm, name: event.target.value })} /></label>
        <label className="field"><span>Age <b className="required">*</b></span><input type="number" required min={0} max={120} step={1} value={patientForm.age} onChange={(event) => setPatientForm({ ...patientForm, age: event.target.value })} /></label>
        <label className="field"><span>Gender <b className="required">*</b></span><select required value={patientForm.gender} onChange={(event) => setPatientForm({ ...patientForm, gender: event.target.value })}><option value="">Select gender</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select></label>
        <label className="field"><span>Phone number <b className="required">*</b></span><input required maxLength={40} inputMode="tel" value={patientForm.phone} onChange={(event) => setPatientForm({ ...patientForm, phone: event.target.value })} /></label>
        <label className="field"><span>Email</span><input type="email" maxLength={254} value={patientForm.email} onChange={(event) => setPatientForm({ ...patientForm, email: event.target.value })} /></label>
        <label className="field"><span>Blood group <b className="required">*</b></span><select required value={patientForm.bloodGroup} onChange={(event) => setPatientForm({ ...patientForm, bloodGroup: event.target.value })}><option value="">Select blood group</option>{["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((group) => <option key={group}>{group}</option>)}</select></label>
        <label className="field"><span>Department <b className="required">*</b></span><input required maxLength={100} value={patientForm.department} onChange={(event) => setPatientForm({ ...patientForm, department: event.target.value })} /></label>
        <label className="field"><span>Attending doctor <b className="required">*</b></span><select required value={patientForm.doctor} onChange={(event) => setPatientForm({ ...patientForm, doctor: event.target.value })}><option value="">Select doctor</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.name}>{doctor.name} - {doctor.specialty}</option>)}</select></label>
        <label className="field"><span>Status <b className="required">*</b></span><select value={patientForm.status} onChange={(event) => setPatientForm({ ...patientForm, status: event.target.value as PatientStatus })}><option>Scheduled</option><option>In treatment</option><option>Admitted</option><option>Discharged</option></select></label>
        <label className="field"><span>Diagnosis</span><input maxLength={500} value={patientForm.diagnosis} onChange={(event) => setPatientForm({ ...patientForm, diagnosis: event.target.value })} /></label>
        <label className="field"><span>Allergies</span><input maxLength={500} value={patientForm.allergies} onChange={(event) => setPatientForm({ ...patientForm, allergies: event.target.value })} /></label>
      </div>
      <div className="form-actions"><button type="button" className="button button-outline" onClick={() => setShowRegistration(false)} disabled={saving}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving patient…" : "Save patient"}</button></div>
    </form>}
    <div className="patient-kpis">
      <section className="panel patient-kpi"><span className="stat-icon blue"><Users size={17} /></span><div><b>{patients.length}</b><span>Total patients</span></div></section>
      <section className="panel patient-kpi"><span className="stat-icon purple"><CalendarDays size={17} /></span><div><b>{seenToday}</b><span>Seen today</span></div></section>
      <section className="panel patient-kpi"><span className="stat-icon orange"><HeartPulse size={17} /></span><div><b>{inTreatment}</b><span>In treatment</span></div></section>
      <section className="panel patient-kpi"><span className="stat-icon green"><BedDouble size={17} /></span><div><b>{admitted}</b><span>Currently admitted</span></div></section>
    </div>
    <div className="patient-workspace">
      <section className="panel patient-list-panel">
        <div className="patient-list-heading"><div><h3>All patients</h3><span>{filteredPatients.length} records</span></div><div className="patient-controls">
          <label className="search-input patient-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, ID, phone..." aria-label="Search patients" /></label>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter patients by status">
            <option>All patients</option><option>In treatment</option><option>Admitted</option><option>Discharged</option><option>Scheduled</option>
          </select>
        </div></div>
        <div className="patient-table">
          <div className="patient-table-header"><span>Patient</span><span>Department</span><span>Last visit</span><span>Status</span></div>
          {filteredPatients.map((patient) => <button className={`patient-row${selectedId === patient.id ? " selected" : ""}`} key={patient.id} onClick={() => setSelectedId(patient.id)} aria-pressed={selectedId === patient.id}>
            <span className="patient-cell"><span className="patient-avatar">{patient.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><b>{patient.name}</b><small>{patient.id} · {patient.age} yrs, {patient.gender}</small></span></span>
            <span className="patient-department">{patient.department}</span><span className="patient-last-visit">{patient.lastVisit}</span><span><StatusBadge value={patient.status} /></span>
          </button>)}
          {loading && <div className="patient-empty"><RefreshCw className="spin" size={22} /><b>Loading saved patients…</b></div>}
          {!loading && filteredPatients.length === 0 && <div className="patient-empty"><Users size={22} /><b>{patients.length === 0 ? "No patients registered yet" : "No patients found"}</b><span>{patients.length === 0 ? "Select Register patient to add the first record." : "Try another name, ID, phone number, or status."}</span></div>}
        </div>
      </section>
      <aside className="panel patient-detail-panel">
        {selectedPatient ? <>
          <div className="patient-detail-top"><span className="patient-detail-avatar">{selectedPatient.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span className="patient-record-id">{selectedPatient.id}</span></div>
          <h3>{selectedPatient.name}</h3><p className="patient-demographic">{selectedPatient.age} years · {selectedPatient.gender}</p>
          <StatusBadge value={selectedPatient.status} />
          <div className="patient-detail-separator" />
          <h4>Patient details</h4>
          <div className="patient-detail-list">
            <div><Phone size={15} /><span><small>Phone</small><b>{selectedPatient.phone}</b></span></div>
            <div><Mail size={15} /><span><small>Email</small><b>{selectedPatient.email}</b></span></div>
            <div><Droplet size={15} /><span><small>Blood group</small><b>{selectedPatient.bloodGroup}</b></span></div>
            <div><HeartPulse size={15} /><span><small>Department</small><b>{selectedPatient.department}</b></span></div>
            <div><UserRound size={15} /><span><small>Attending doctor</small><b>{selectedPatient.doctor}</b></span></div>
          </div>
          <div className="patient-clinical-note"><small>Visit note · {selectedPatient.lastVisit}</small><b>{selectedPatient.diagnosis}</b><span>Allergies: {selectedPatient.allergies}</span></div>
          <button type="button" className="button button-danger patient-delete-button" onClick={deleteSelectedPatient} disabled={deleting} aria-label={`Delete ${selectedPatient.name}`}>
            <Trash2 size={15} />{deleting ? "Deleting patient…" : "Delete patient"}
          </button>
        </> : <div className="patient-empty"><Users size={22} /><b>Select a patient</b><span>Patient details will appear here.</span></div>}
      </aside>
    </div>
    <p className="patient-demo-note"><ShieldCheck size={14} /> Patient records are loaded from your Supabase account.</p>
  </div>;
}

function AppointmentPage({ patients, appointments, doctors, onSubmit, saving, loading, error }: {
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  doctors: DoctorRecord[];
  onSubmit: (appointment: Omit<AppointmentRecord, "id">) => Promise<void>;
  saving: boolean;
  loading: boolean;
  error: string;
}) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState(todayInput);
  const [gender, setGender] = useState("");
  const [consultationType, setConsultationType] = useState("New consultation");
  const [fee, setFee] = useState("");
  const [age, setAge] = useState({ years: "", months: "", days: "" });
  const normalizedPhone = phone.replace(/\D/g, "");
  const foundPatient = normalizedPhone.length >= 7
    ? patients.find((patient) => patient.phone.replace(/\D/g, "") === normalizedPhone)
    : undefined;
  const appointmentsOnDate = appointments.filter((appointment) => appointment.visitDate === date).length;

  return <div className="workflow-layout">
    <div className="workflow-main">
      <SectionHeading title="Appointment details" subtitle="Fill in the patient and consultation information to reserve a visit." />
      {error && <p className="settings-error" role="alert">{error}</p>}
      <section className="panel form-panel">
        <div className="form-section-title"><span className="step-number">01</span><div><h3>Patient information</h3><p>Enter a phone number to check for existing patient records.</p></div></div>
        <div className="form-grid">
          <label className="field"><span>Phone number <b className="required">*</b></span><div className="input-with-prefix"><span>+1</span><input required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="(555) 000-0000" inputMode="tel" /></div>{foundPatient && <small className="field-hint success-hint"><Check size={13} /> Patient found — ID {foundPatient.id}</small>}</label>
          <label className="field"><span>Patient name <b className="required">*</b></span><input required value={name || foundPatient?.name || ""} onChange={(event) => setName(event.target.value)} placeholder="Full name" /></label>
          <div className="field age-field"><span>Age</span><div className="age-inputs">{(["years", "months", "days"] as const).map((unit) => <label key={unit}><input type="number" min="0" max={unit === "years" ? 120 : unit === "months" ? 11 : 30} placeholder="00" value={age[unit]} onChange={(event) => setAge({ ...age, [unit]: event.target.value })} /><small>{unit === "years" ? "Years" : unit === "months" ? "Months" : "Days"}</small></label>)}</div></div>
          <label className="field"><span>Gender</span><select value={gender || foundPatient?.gender || ""} onChange={(event) => setGender(event.target.value)}><option value="">Select gender</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select></label>
        </div>
      </section>
      <section className="panel form-panel">
        <div className="form-section-title"><span className="step-number">02</span><div><h3>Consultation details</h3><p>Choose the doctor and a date that works for your patient.</p></div></div>
        <div className="form-grid">
          <label className="field"><span>Assign doctor <b className="required">*</b></span><select required value={doctor} onChange={(event) => { setDoctor(event.target.value); setFee(String(doctors.find((item) => item.name === event.target.value)?.consultation_fee ?? "")); }}><option value="">Select a doctor</option>{doctors.map((item) => <option value={item.name} key={item.id}>{item.name} - {item.specialty}</option>)}</select>{doctor && doctors.find((item) => item.name === doctor)?.available && <small className="field-hint"><span className="live-dot" /> {doctors.find((item) => item.name === doctor)?.available}</small>}</label>
          <label className="field"><span>Visit date</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label className="field"><span>Consultation type</span><select value={consultationType} onChange={(event) => setConsultationType(event.target.value)}><option>New consultation</option><option>Follow-up</option><option>Teleconsultation</option></select></label>
          <label className="field"><span>Consultation fee <b className="required">*</b></span><input type="number" required min={0} step="0.01" value={fee} onChange={(event) => setFee(event.target.value)} placeholder="0.00" /></label>
        </div>
      </section>
      <div className="form-actions"><button className="button button-outline" onClick={() => { setPhone(""); setName(""); setDoctor(""); setDate(todayInput); setGender(""); setConsultationType("New consultation"); setFee(""); setAge({ years: "", months: "", days: "" }); }}>Reset form</button><button className="button button-primary" disabled={saving || loading || !doctor || !date || !phone.trim() || (!name.trim() && !foundPatient) || fee === ""} onClick={() => void onSubmit({
        patientName: name.trim() || foundPatient?.name || "",
        phone: phone.trim(),
        ageYears: Number(age.years) || foundPatient?.age || 0,
        ageMonths: Number(age.months) || 0,
        ageDays: Number(age.days) || 0,
        gender: gender || foundPatient?.gender || "",
        doctor,
        visitDate: date,
        consultationType,
        fee: Number(fee),
      })}><Check size={16} /> {loading ? "Loading saved records…" : saving ? "Saving appointment…" : "Confirm appointment"}</button></div>
    </div>
    <aside className="workflow-aside">
      <section className="panel token-card"><div className="token-top"><span className="stat-icon blue"><TicketIcon /></span><span className="live-badge"><i /> From Supabase</span></div><h3>Scheduled visits</h3><p>Appointments on the selected date</p><div className="token-number"><b>{appointmentsOnDate}</b></div><div className="token-foot"><span>Selected date</span><b>{date}</b></div></section>
      <section className="panel fee-card"><h3>Payment summary</h3><p>Consultation fee entered for this appointment</p><div className="fee-total"><span>Consultation fee</span><b>{fee === "" ? "—" : money(Number(fee))}</b></div><span className="secure-note"><ShieldCheck size={14} /> Fee saved with the appointment</span></section>
      <div className="info-note"><span><ClipboardList size={17} /></span><p><b>Good to know</b>Existing patient details are matched from your saved patient records.</p></div>
    </aside>
  </div>;
}

function TicketIcon() { return <span className="ticket-glyph">#</span>; }

function AppointmentRecordsPage({ appointments, loading, error, changePage }: {
  appointments: AppointmentRecord[];
  loading: boolean;
  error: string;
  changePage: (page: Page) => void;
}) {
  return <>
    <div className="dashboard-heading records-heading">
      <div><h2>Appointment records</h2><p>Review outpatient appointments and consultation details.</p></div>
      <button className="button button-primary" onClick={() => changePage("Take New Appointment")}><Plus size={16} /> New appointment</button>
    </div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    <section className="panel records-panel">
      <div className="records-toolbar"><div><h3>All appointments <span className="table-count">{appointments.length}</span></h3><p>Appointments are saved to your Supabase account.</p></div></div>
      <div className="table-scroll"><table><thead><tr><th>PATIENT</th><th>PHONE</th><th>DOCTOR</th><th>VISIT DATE</th><th>CONSULTATION</th><th>FEE</th></tr></thead><tbody>
        {appointments.map((appointment) => <tr key={appointment.id}>
          <td><div className="patient-cell"><span className="patient-avatar">{appointment.patientName.split(" ").map((word) => word[0]).slice(0, 2).join("")}</span><span><b>{appointment.patientName}</b><small>{[appointment.ageYears && `${appointment.ageYears} yrs`, appointment.gender].filter(Boolean).join(" · ") || "Age and gender not provided"}</small></span></div></td>
          <td>{appointment.phone}</td><td>{appointment.doctor}</td><td>{appointment.visitDate}</td><td>{appointment.consultationType}</td><td><b className="table-total">{money(appointment.fee)}</b></td>
        </tr>)}
      </tbody></table>
      {loading && <div className="empty-table"><RefreshCw className="spin" size={20} /><b>Loading saved appointments…</b></div>}
      {!loading && appointments.length === 0 && <div className="empty-table"><span><CalendarDays size={20} /></span><b>No appointments found</b><p>Create an appointment to add a record here.</p></div>}
      </div>
    </section>
  </>;
}

function LabOrderPage({ patients, services, onSubmit, saving, loading, error }: {
  patients: PatientRecord[];
  services: LabServiceRecord[];
  onSubmit: (order: LabOrder) => Promise<void>;
  saving: boolean;
  loading: boolean;
  error: string;
}) {
  const [source, setSource] = useState("New Patient");
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [category, setCategory] = useState("All services");
  const [query, setQuery] = useState("");
  const [patient, setPatient] = useState("");
  const [phone, setPhone] = useState("");
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<LabPaymentMethod>("Pay at reception");
  const [cart, setCart] = useState<LabOrderItem[]>([]);
  const subtotal = cart.reduce((sum, item) => sum + item.rate * item.quantity, 0);
  const total = Math.max(0, subtotal - discount);
  const categories = Array.from(new Set(services.map((service) => service.category)));
  const filteredServices = services.filter((service) => (category === "All services" || service.category === category) && service.name.toLowerCase().includes(query.toLowerCase()));
  const addService = (service: LabServiceRecord) => setCart((current) => {
    const existing = current.find((item) => item.name === service.name);
    return existing ? current.map((item) => item.name === service.name ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { name: service.name, rate: service.rate, quantity: 1 }];
  });
  const setQuantity = (name: string, quantity: number) => setCart((current) => quantity <= 0 ? current.filter((item) => item.name !== name) : current.map((item) => item.name === name ? { ...item, quantity } : item));

  return <div className="workflow-layout lab-workflow">
    <div className="workflow-main">
      <SectionHeading title="Create lab order" subtitle="Select tests and create an invoice for a new or existing patient." />
      {error && <p className="settings-error" role="alert">{error}</p>}
      <section className="panel form-panel">
        <div className="form-section-title"><span className="step-number">01</span><div><h3>Patient & order source</h3><p>Choose where this lab order is coming from.</p></div></div>
        <div className="source-options">{["New Patient", "Old Patient", "Prescription Patient"].map((item) => <button key={item} onClick={() => {
          setSource(item);
          if (item === "New Patient") {
            setSelectedPatientId("");
            setPatient("");
            setPhone("");
          }
        }} className={source === item ? "source-active" : ""}><span className="radio-dot" />{item}</button>)}</div>
        {source === "Old Patient" && <label className="field prescription-search"><span>Select saved patient <b className="required">*</b></span><select required value={selectedPatientId} disabled={loading} onChange={(event) => {
          const selectedPatient = patients.find((record) => record.id === event.target.value);
          setSelectedPatientId(event.target.value);
          setPatient(selectedPatient?.name ?? "");
          setPhone(selectedPatient?.phone ?? "");
        }}><option value="">{loading ? "Loading saved patients…" : "Choose a patient"}</option>{patients.map((record) => <option key={record.id} value={record.id}>{record.name} · {record.id}</option>)}</select>{!loading && patients.length === 0 && <small className="field-hint">No saved patients are available. Register a patient first.</small>}</label>}
        {source === "Prescription Patient" && <label className="field prescription-search"><span>Search prescription</span><div className="search-input"><Search size={16} /><input placeholder="Search by prescription number or patient..." value={query} onChange={(event) => setQuery(event.target.value)} /></div></label>}
        <div className="form-grid patient-order-grid">
          <label className="field"><span>Patient name <b className="required">*</b></span><input value={patient} onChange={(event) => setPatient(event.target.value)} placeholder="Enter patient's full name" /></label>
          <label className="field"><span>Phone number <b className="required">*</b></span><div className="input-with-prefix"><span>+1</span><input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="(555) 000-0000" inputMode="tel" /></div></label>
        </div>
      </section>
      <section className="panel service-panel">
        <div className="panel-heading"><div><h3>Select services</h3><p>Diagnostic test catalog from Supabase.</p></div><span className="service-count">{services.length} services</span></div>
        <div className="service-toolbar"><div className="search-input"><Search size={16} /><input placeholder="Search tests..." value={query} onChange={(event) => setQuery(event.target.value)} /></div><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by service category"><option>All services</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></div>
        <div className="service-list">{filteredServices.map((service) => <div className="service-row" key={service.id}><span className="service-icon"><FlaskConical size={17} /></span><div className="service-name"><b>{service.name}</b><small>{service.category}</small></div><b className="service-rate">{money(service.rate)}</b><button className="add-service" onClick={() => addService(service)} aria-label={`Add ${service.name}`}><Plus size={16} /></button></div>)}{filteredServices.length === 0 && <div className="empty-search">{services.length === 0 ? "No services are configured. Add a lab service in Master Data." : "No services match your search."}</div>}</div>
      </section>
    </div>
    <aside className="workflow-aside order-aside">
      <section className="panel order-summary">
        <div className="panel-heading"><div><h3>Order summary</h3><p>{cart.length} {cart.length === 1 ? "test" : "tests"} selected</p></div><span className="summary-bag"><FlaskConical size={17} /></span></div>
        <div className="cart-list">{cart.length === 0 ? <div className="cart-empty"><span><ClipboardList size={20} /></span><b>No tests added yet</b><small>Choose a service to add it to this order.</small></div> : cart.map((item) => <div className="cart-item" key={item.name}><div><b>{item.name}</b><small>{money(item.rate)} each</small></div><div className="quantity-control"><button aria-label={`Remove one ${item.name}`} onClick={() => setQuantity(item.name, item.quantity - 1)}>−</button><span>{item.quantity}</span><button aria-label={`Add one ${item.name}`} onClick={() => setQuantity(item.name, item.quantity + 1)}>+</button></div><b className="cart-price">{money(item.rate * item.quantity)}</b></div>)}</div>
        <div className="summary-totals"><div><span>Subtotal</span><b>{money(subtotal)}</b></div><label><span>Discount</span><div className="discount-field"><span>$</span><input type="number" min="0" max={subtotal} value={discount || ""} onChange={(event) => setDiscount(Math.min(subtotal, Number(event.target.value)))} placeholder="0.00" /></div></label><div className="total-line"><span>Total payable</span><b>{money(total)}</b></div></div>
        <label className="field payment-field"><span>Payment method</span><select value={paymentMethod} onChange={(event) => { if (isLabPaymentMethod(event.target.value)) setPaymentMethod(event.target.value); }}><option>Pay at reception</option><option>Cash</option><option>Credit card</option><option>Insurance / TPA</option></select></label>
        <button className="button button-primary full-button" disabled={saving || loading || !cart.length || !patient.trim() || phone.replace(/\D/g, "").length < 10 || (source === "Old Patient" && !selectedPatientId)} onClick={() => void onSubmit({ invoice: `INV-${Date.now().toString(36).toUpperCase()}`, date: todayInput, patient: patient.trim(), phone: phone.trim(), total, discount, items: cart, paymentMethod, payment: paymentMethod === "Pay at reception" ? "Unpaid" : "Paid", status: "Pending" })}><ClipboardList size={16} /> {loading ? "Loading saved records…" : saving ? "Saving invoice…" : "Generate invoice"}</button>
        <small className="invoice-note"><ShieldCheck size={13} /> This invoice will be saved to your Supabase account.</small>
      </section>
    </aside>
  </div>;
}

function LabRecordsPage({ orders, onUpdateOrder, search, setSearch, showNotice, changePage, loading, error }: {
  orders: LabOrder[];
  onUpdateOrder: (invoice: string, field: "payment" | "status") => Promise<boolean>;
  search: string;
  setSearch: (value: string) => void;
  showNotice: (message: string) => void;
  changePage: (page: Page) => void;
  loading: boolean;
  error: string;
}) {
  const [paymentFilter, setPaymentFilter] = useState("All payments");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [pageNumber, setPageNumber] = useState(1);
  const filtered = orders.filter((order) => `${order.invoice} ${order.patient} ${order.phone}`.toLowerCase().includes(search.toLowerCase()) && (paymentFilter === "All payments" || order.payment === paymentFilter) && (statusFilter === "All statuses" || order.status === statusFilter));
  const start = (pageNumber - 1) * 5;
  const visible = filtered.slice(start, start + 5);
  const downloadInvoice = async (order: LabOrder) => {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setFillColor(106, 184, 255);
    pdf.roundedRect(18, 18, 12, 12, 3, 3, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(12);
    pdf.text("+", 21.3, 26.4);
    pdf.setTextColor(44, 49, 55);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(19);
    pdf.text("Careflow Health Systems", 36, 27);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(112, 127, 142);
    pdf.setFontSize(10);
    pdf.text("LABORATORY INVOICE", 18, 48);
    pdf.setDrawColor(225, 232, 239);
    pdf.line(18, 53, 192, 53);
    pdf.setTextColor(44, 49, 55);
    pdf.setFontSize(11);
    pdf.text(`Invoice: ${order.invoice}`, 18, 67);
    pdf.text(`Date: ${order.date}`, 18, 76);
    pdf.text(`Patient: ${order.patient}`, 18, 91);
    pdf.text(`Phone: ${order.phone}`, 18, 100);
    pdf.setFontSize(9);
    pdf.text("TESTS", 18, 114);
    const displayedItems = order.items.slice(0, 4);
    displayedItems.forEach((item, index) => {
      pdf.text(`${item.name} x${item.quantity}  ${money(item.rate * item.quantity)}`, 18, 122 + index * 7);
    });
    let detailsEndY = 122 + displayedItems.length * 7;
    if (order.items.length > displayedItems.length) {
      pdf.text(`And ${order.items.length - displayedItems.length} more test(s)`, 18, detailsEndY);
      detailsEndY += 7;
    }
    pdf.text(`Discount: ${money(order.discount)}`, 18, detailsEndY + 2);
    const totalY = detailsEndY + 8;
    pdf.setFillColor(244, 248, 252);
    pdf.roundedRect(18, totalY, 174, 28, 3, 3, "F");
    pdf.setTextColor(105, 121, 137);
    pdf.setFontSize(10);
    pdf.text("TOTAL DUE", 26, totalY + 12);
    pdf.setTextColor(44, 49, 55);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(16);
    pdf.text(money(order.total), 26, totalY + 22);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(`Payment: ${order.payment}`, 18, totalY + 41);
    pdf.text(`Method: ${order.paymentMethod}`, 18, totalY + 50);
    pdf.text(`Order status: ${order.status}`, 18, totalY + 59);
    pdf.setTextColor(130, 144, 158);
    pdf.setFontSize(9);
    pdf.text("Thank you for choosing Careflow. Please contact reception with any questions.", 18, totalY + 79);
    pdf.save(`${order.invoice}.pdf`);
    showNotice("Invoice downloaded");
  };
  return <>
    <div className="dashboard-heading records-heading"><div><h2>Lab order records</h2><p>Manage patient orders, payments, and report status.</p></div><button className="button button-primary" onClick={() => changePage("Take Lab Order")}><Plus size={16} /> New lab order</button></div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="records-kpis"><div className="panel records-kpi"><span className="stat-icon blue"><FlaskConical size={17} /></span><div><b>{orders.length}</b><small>Total orders</small></div></div><div className="panel records-kpi"><span className="stat-icon green"><Check size={17} /></span><div><b>{orders.filter((item) => item.status === "Completed" && dateKey(item.date) === dateKey(todayInput)).length}</b><small>Completed today</small></div></div><div className="panel records-kpi"><span className="stat-icon purple"><Wallet size={17} /></span><div><b>{money(orders.filter((item) => item.payment !== "Paid").reduce((sum, item) => sum + item.total, 0))}</b><small>Outstanding balance</small></div></div></div>
    <section className="panel records-panel">
      <div className="records-toolbar"><div><h3>All lab orders <span className="table-count">{filtered.length}</span></h3><p>View and update diagnostic orders.</p></div><div className="table-filters"><label className="search-input table-search"><Search size={15} /><input placeholder="Search patient or invoice..." value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1); }} /></label><select value={paymentFilter} onChange={(event) => { setPaymentFilter(event.target.value); setPageNumber(1); }} aria-label="Filter payment status"><option>All payments</option><option>Paid</option><option>Unpaid</option><option>Due</option></select><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPageNumber(1); }} aria-label="Filter order status"><option>All statuses</option><option>Pending</option><option>Sample Collected</option><option>Completed</option></select></div></div>
      <div className="table-scroll"><table><thead><tr><th>INVOICE NO.</th><th>DATE</th><th>PATIENT</th><th>TESTS</th><th>DISCOUNT</th><th>TOTAL</th><th>PAYMENT</th><th>METHOD</th><th>ORDER STATUS</th><th /></tr></thead><tbody>{visible.map((order) => <tr key={order.invoice}><td><button className="invoice-link" onClick={() => showNotice(`${order.invoice}: ${order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ") || "No test details"}`)}>{order.invoice}</button></td><td>{order.date}</td><td><div className="patient-cell"><span className="patient-avatar">{order.patient.split(" ").map((word) => word[0]).slice(0, 2).join("")}</span><span><b>{order.patient}</b><small>{order.phone}</small></span></div></td><td>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ") || "—"}</td><td>{money(order.discount)}</td><td><b className="table-total">{money(order.total)}</b></td><td><StatusBadge value={order.payment} /></td><td>{order.paymentMethod}</td><td><StatusBadge value={order.status} /></td><td><div className="row-actions"><button title={order.payment === "Paid" ? "Payment collected" : "Collect payment"} disabled={order.payment === "Paid"} onClick={async () => { if (await onUpdateOrder(order.invoice, "payment")) showNotice(`Payment collected for ${order.invoice}`); }}><Wallet size={15} /></button><button title="Update invoice status" disabled={order.status === "Completed"} onClick={async () => { if (await onUpdateOrder(order.invoice, "status")) showNotice(`Order status updated for ${order.invoice}`); }}><Activity size={15} /></button><button title="Download invoice" onClick={() => downloadInvoice(order)}><Download size={15} /></button></div></td></tr>)}</tbody></table>
      {loading && <div className="empty-table"><RefreshCw className="spin" size={20} /><b>Loading saved lab orders…</b></div>}
      {!loading && visible.length === 0 && <div className="empty-table"><span><Search size={20} /></span><b>No lab orders found</b><p>Try changing your search or filters.</p></div>}
      </div>
      <div className="table-footer"><span>Showing <b>{filtered.length ? start + 1 : 0}–{Math.min(start + 5, filtered.length)}</b> of <b>{filtered.length}</b> orders</span><div><button aria-label="Previous page" disabled={pageNumber === 1} onClick={() => setPageNumber((value) => Math.max(1, value - 1))}><ChevronLeft size={16} /></button><button className="page-current">{pageNumber}</button><button aria-label="Next page" disabled={start + 5 >= filtered.length} onClick={() => setPageNumber((value) => value + 1)}><ChevronRight size={16} /></button></div></div>
    </section>
  </>;
}

function StatusBadge({ value }: { value: PaymentStatus | LabStatus | PatientStatus }) {
  const className = value.toLowerCase().replace(/ /g, "-");
  return <span className={`status-badge ${className}`}><i />{value}</span>;
}

function HospitalSettingsPage({ settings, onSave, showNotice, saving, loading, error }: {
  settings: HospitalSettings;
  onSave: (settings: HospitalSettings) => Promise<void>;
  showNotice: (message: string) => void;
  saving: boolean;
  loading: boolean;
  error: string;
}) {
  const [form, setForm] = useState(settings);
  useEffect(() => setForm(settings), [settings]);
  const updateField = (field: "hospitalName" | "username", value: string) => setForm((current) => ({ ...current, [field]: value }));
  const handleLogoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showNotice("Choose an image file for the hospital logo.");
      event.target.value = "";
      return;
    }
    if (file.size > 1024 * 1024) {
      showNotice("Choose a logo image smaller than 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== "string") {
        showNotice("The selected logo could not be read.");
        return;
      }
      setForm((current) => ({ ...current, logoDataUrl: dataUrl }));
    };
    reader.onerror = () => showNotice("The selected logo could not be read.");
    reader.readAsDataURL(file);
  };
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const updatedSettings = { ...form, hospitalName: form.hospitalName.trim(), username: form.username.trim() };
    void onSave(updatedSettings);
  };

  return <div className="settings-page">
    <div className="dashboard-heading">
      <div><h2>Hospital settings</h2><p>Personalize your workspace with your hospital details and logo.</p></div>
    </div>
    <form className="panel settings-panel" onSubmit={save}>
      <div className="settings-section-heading"><span className="stat-icon blue"><Settings size={19} /></span><div><h3>Workspace identity</h3><p>These details appear across your hospital dashboard.</p></div></div>
      {loading && <p className="settings-feedback">Loading your saved settings…</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}
      <div className="settings-fields">
        <label className="settings-field"><span>Hospital name</span><input required maxLength={80} value={form.hospitalName} onChange={(event) => updateField("hospitalName", event.target.value)} placeholder="Enter hospital name" /></label>
        <label className="settings-field"><span>Username</span><input required maxLength={60} value={form.username} onChange={(event) => updateField("username", event.target.value)} placeholder="Enter your name" /></label>
      </div>
      <div className="settings-logo-section">
        <div className="settings-section-heading"><span className="stat-icon green"><Activity size={19} /></span><div><h3>Hospital logo</h3><p>Upload a square image for the navigation bar. PNG, JPG, or SVG up to 1 MB.</p></div></div>
        <div className="settings-logo-control">
          <div className="settings-logo-preview">{form.logoDataUrl ? <img src={form.logoDataUrl} alt="Hospital logo preview" /> : <Activity size={27} />}</div>
          <label className="button button-outline settings-upload">Choose image<input type="file" accept="image/*" onChange={handleLogoChange} /></label>
          {form.logoDataUrl && <button className="settings-remove-logo" type="button" onClick={() => setForm((current) => ({ ...current, logoDataUrl: "" }))}>Remove logo</button>}
        </div>
      </div>
      <div className="settings-actions"><span>Settings, patient records, lab orders, and appointments are saved to your Supabase account.</span><button className="button button-primary" type="submit" disabled={saving || loading}><Check size={17} /> {saving ? "Saving…" : "Save settings"}</button></div>
    </form>
  </div>;
}

function WorkflowCatalogsPage({ doctors, services, onSaveDoctor, onDeleteDoctor, onSaveService, onDeleteService }: {
  doctors: DoctorRecord[];
  services: LabServiceRecord[];
  onSaveDoctor: (doctor: DoctorRecord) => Promise<void>;
  onDeleteDoctor: (id: string) => Promise<void>;
  onSaveService: (service: LabServiceRecord) => Promise<void>;
  onDeleteService: (id: string) => Promise<void>;
}) {
  const [doctorForm, setDoctorForm] = useState({ id: "", name: "", specialty: "", available: "", consultationFee: "" });
  const [serviceForm, setServiceForm] = useState({ id: "", name: "", category: "", rate: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const saveDoctor = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSaveDoctor({
        id: doctorForm.id || crypto.randomUUID(),
        name: doctorForm.name.trim(),
        specialty: doctorForm.specialty.trim(),
        available: doctorForm.available.trim(),
        consultation_fee: Number(doctorForm.consultationFee),
        created_at: new Date().toISOString(),
      });
      setDoctorForm({ id: "", name: "", specialty: "", available: "", consultationFee: "" });
    } catch (saveError) {
      console.error("Could not save doctor catalog entry:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Could not save doctor.");
    } finally {
      setSaving(false);
    }
  };
  const saveService = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSaveService({
        id: serviceForm.id || crypto.randomUUID(),
        name: serviceForm.name.trim(),
        category: serviceForm.category.trim(),
        rate: Number(serviceForm.rate),
        created_at: new Date().toISOString(),
      });
      setServiceForm({ id: "", name: "", category: "", rate: "" });
    } catch (saveError) {
      console.error("Could not save lab service catalog entry:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Could not save lab service.");
    } finally {
      setSaving(false);
    }
  };
  const removeDoctor = async (doctor: DoctorRecord) => {
    if (!window.confirm(`Remove ${doctor.name} from the doctor catalog?`)) return;
    setSaving(true);
    setError("");
    try {
      await onDeleteDoctor(doctor.id);
      if (doctorForm.id === doctor.id) setDoctorForm({ id: "", name: "", specialty: "", available: "", consultationFee: "" });
    } catch (deleteError) {
      console.error("Could not remove doctor catalog entry:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Could not remove doctor.");
    } finally {
      setSaving(false);
    }
  };
  const removeService = async (service: LabServiceRecord) => {
    if (!window.confirm(`Remove ${service.name} from the lab catalog?`)) return;
    setSaving(true);
    setError("");
    try {
      await onDeleteService(service.id);
      if (serviceForm.id === service.id) setServiceForm({ id: "", name: "", category: "", rate: "" });
    } catch (deleteError) {
      console.error("Could not remove lab service catalog entry:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Could not remove lab service.");
    } finally {
      setSaving(false);
    }
  };

  return <div className="workflow-catalogs">
    <div className="dashboard-heading"><div><h2>Workflow catalogs</h2><p>Manage the doctors and lab tests used in appointments and orders.</p></div></div>
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="catalog-grid">
      <section className="panel catalog-panel">
        <div className="panel-heading"><div><h3>Doctors</h3><p>Appointment options and consultation fees</p></div></div>
        <div className="catalog-items">{doctors.map((doctor) => <div className="catalog-item" key={doctor.id}><div><b>{doctor.name}</b><small>{doctor.specialty} · {doctor.available || "Availability not set"} · {money(doctor.consultation_fee)}</small></div><div className="catalog-item-actions"><button type="button" className="button button-outline" disabled={saving} onClick={() => setDoctorForm({ id: doctor.id, name: doctor.name, specialty: doctor.specialty, available: doctor.available, consultationFee: String(doctor.consultation_fee) })}>Edit</button><button type="button" className="button button-outline" disabled={saving} onClick={() => void removeDoctor(doctor)}>Remove</button></div></div>)}{doctors.length === 0 && <p className="catalog-empty">No doctors configured.</p>}</div>
        <form className="catalog-form" onSubmit={(event) => void saveDoctor(event)}>
          <h4>{doctorForm.id ? "Edit doctor" : "Add doctor"}</h4>
          <div className="catalog-form-grid">
            <label className="field"><span>Name <b className="required">*</b></span><input required maxLength={200} value={doctorForm.name} onChange={(event) => setDoctorForm({ ...doctorForm, name: event.target.value })} /></label>
            <label className="field"><span>Specialty <b className="required">*</b></span><input required maxLength={120} value={doctorForm.specialty} onChange={(event) => setDoctorForm({ ...doctorForm, specialty: event.target.value })} /></label>
            <label className="field"><span>Availability</span><input maxLength={200} value={doctorForm.available} onChange={(event) => setDoctorForm({ ...doctorForm, available: event.target.value })} /></label>
            <label className="field"><span>Consultation fee <b className="required">*</b></span><input type="number" required min={0} step="0.01" value={doctorForm.consultationFee} onChange={(event) => setDoctorForm({ ...doctorForm, consultationFee: event.target.value })} /></label>
          </div>
          <div className="form-actions"><button type="button" className="button button-outline" disabled={saving || !doctorForm.id} onClick={() => setDoctorForm({ id: "", name: "", specialty: "", available: "", consultationFee: "" })}>Cancel edit</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save doctor"}</button></div>
        </form>
      </section>
      <section className="panel catalog-panel">
        <div className="panel-heading"><div><h3>Lab services</h3><p>Tests and rates for lab orders</p></div></div>
        <div className="catalog-items">{services.map((service) => <div className="catalog-item" key={service.id}><div><b>{service.name}</b><small>{service.category} · {money(service.rate)}</small></div><div className="catalog-item-actions"><button type="button" className="button button-outline" disabled={saving} onClick={() => setServiceForm({ id: service.id, name: service.name, category: service.category, rate: String(service.rate) })}>Edit</button><button type="button" className="button button-outline" disabled={saving} onClick={() => void removeService(service)}>Remove</button></div></div>)}{services.length === 0 && <p className="catalog-empty">No lab services configured.</p>}</div>
        <form className="catalog-form" onSubmit={(event) => void saveService(event)}>
          <h4>{serviceForm.id ? "Edit lab service" : "Add lab service"}</h4>
          <div className="catalog-form-grid">
            <label className="field"><span>Name <b className="required">*</b></span><input required maxLength={200} value={serviceForm.name} onChange={(event) => setServiceForm({ ...serviceForm, name: event.target.value })} /></label>
            <label className="field"><span>Category <b className="required">*</b></span><input required maxLength={100} value={serviceForm.category} onChange={(event) => setServiceForm({ ...serviceForm, category: event.target.value })} /></label>
            <label className="field"><span>Rate <b className="required">*</b></span><input type="number" required min={0} step="0.01" value={serviceForm.rate} onChange={(event) => setServiceForm({ ...serviceForm, rate: event.target.value })} /></label>
          </div>
          <div className="form-actions"><button type="button" className="button button-outline" disabled={saving || !serviceForm.id} onClick={() => setServiceForm({ id: "", name: "", category: "", rate: "" })}>Cancel edit</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save service"}</button></div>
        </form>
      </section>
    </div>
  </div>;
}

function ModulePage({ page, changePage, showNotice }: { page: Page; changePage: (page: Page) => void; showNotice: (message: string) => void }) {
  const modules: Record<string, { icon: typeof Users; features: string[]; action: string }> = {
    Prescription: { icon: ClipboardList, features: ["Digital prescriptions with hospital letterhead", "Medicine dosage and duration library", "Advised tests and patient history", "Print-ready prescription records"], action: "Create prescription" },
    "App Users": { icon: Users, features: ["Role-based access for 7 staff types", "User status and login history", "Module-level permissions", "Secure account management"], action: "Invite team member" },
    "Master Data": { icon: Settings, features: ["Departments, doctors, and schedules", "Wards, rooms, and bed types", "Lab tests, rates, and reference ranges", "Medicines, taxes, and insurance"], action: "Manage settings" },
    "Patients & EMR": { icon: Users, features: ["Patient demographics and unique IDs", "Medical history, allergies, and vitals", "Visit timeline and clinical documents", "Registration and patient search"], action: "Register patient" },
    "Doctor Scheduling": { icon: CalendarDays, features: ["Weekly doctor schedule and shifts", "Availability and leave management", "Appointment rescheduling", "Online and in-person slots"], action: "Schedule appointment" },
    "IPD & Bed Management": { icon: BedDouble, features: ["Live ward and bed availability", "Admissions, transfers, and discharge", "Nurse notes and daily rounds", "Occupancy by bed type"], action: "View bed map" },
    "Billing & Invoicing": { icon: Wallet, features: ["OPD, IPD, laboratory, and pharmacy bills", "Advance, split, and refund payments", "Insurance and TPA claims", "Tax and outstanding balance tracking"], action: "Create invoice" },
    "Pharmacy & Inventory": { icon: FlaskConical, features: ["Medicine stock and batch tracking", "Expiry alerts and purchase orders", "Supplier and inventory management", "Prescription-linked dispensing"], action: "View inventory" },
    "Reports & Analytics": { icon: Activity, features: ["Daily and monthly revenue reports", "Doctor and department performance", "Laboratory test volume", "Exportable operational summaries"], action: "View dashboard" },
    "Emergency & Casualty": { icon: Activity, features: ["Rapid patient registration", "Triage levels and acuity tracking", "Emergency care team assignments", "Ambulance arrival coordination"], action: "Register patient" },
    "Radiology & Imaging": { icon: Search, features: ["Imaging orders and scheduling", "Radiology report uploads", "DICOM and PDF study records", "Patient imaging history"], action: "Create imaging order" },
    "Operation Theatre": { icon: CalendarDays, features: ["Operating-room schedule", "Surgeon and care-team assignments", "Pre- and post-operative notes", "Procedure consumables tracking"], action: "Schedule procedure" },
    "Nurse Station": { icon: Users, features: ["Medication administration chart", "Vitals and observation tracking", "Nursing task lists", "Ward-level patient handover"], action: "View ward beds" },
    "Blood Bank": { icon: Activity, features: ["Stock by blood group", "Donor profiles and donation history", "Cross-match and transfusion requests", "Low-stock monitoring"], action: "Review blood stock" },
    "Ambulance & Transport": { icon: CalendarDays, features: ["Ambulance and vehicle availability", "Dispatch and trip tracking", "Crew and driver assignments", "Patient transfer coordination"], action: "Review transport" },
    "HR & Payroll": { icon: Users, features: ["Staff attendance and shift rosters", "Leave requests and balances", "Payroll and salary records", "Employee directory"], action: "Manage staff" },
    "Accounts & Finance": { icon: Wallet, features: ["Income and expense ledgers", "Daily closing and reconciliation", "Due and refund management", "Profit and loss summaries"], action: "Review finances" },
    Notifications: { icon: Bell, features: ["Appointment reminders", "Report-ready alerts", "Payment due notifications", "SMS, WhatsApp, and email preferences"], action: "Manage notifications" },
    "Patient Portal": { icon: Users, features: ["Online appointment booking", "Download reports and prescriptions", "Pay outstanding bills", "Telemedicine visit access"], action: "Preview patient portal" },
    "Queue Display": { icon: LayoutDashboard, features: ["Live token and doctor queue", "Waiting-room display mode", "Now-serving announcements", "Department-specific queue views"], action: "Open queue display" },
    "Audit & Security": { icon: ShieldCheck, features: ["User activity and access history", "Role-based permissions", "Session and sign-in controls", "Backup and privacy settings"], action: "Review security" },
    "Branches & Languages": { icon: Settings, features: ["Multiple hospital locations", "Branch-level department settings", "English and local-language labels", "Print template configuration"], action: "Manage branches" },
  };
  const data = modules[page] ?? modules.Prescription;
  const Icon = data.icon;
  const clickAction = () => {
    if (page === "Patients & EMR" || page === "Doctor Scheduling") changePage("Take New Appointment");
    else if (page === "Reports & Analytics") changePage("Dashboard");
    else if (page === "Billing & Invoicing") changePage("Lab Order Records");
    else if (page === "Pharmacy & Inventory" || page === "Master Data") changePage("Take Lab Order");
    else if (page === "Emergency & Casualty") changePage("Take New Appointment");
    else if (page === "Radiology & Imaging") changePage("Take Lab Order");
    else showNotice(`${data.action} is ready to connect to your hospital workflow.`);
  };
  return <div className="module-page"><section className="panel module-hero"><span className="module-icon"><Icon size={23} /></span><div><span className="eyebrow">CAREFlow HOSPITAL ERP</span><h2>{page}</h2><p>{pageDescription(page)}</p></div><span className="coming-badge"><i /> Module overview</span></section><div className="module-content"><div><SectionHeading title="Built for your care team" subtitle="A connected workflow designed to keep patient care moving." /><div className="module-feature-grid">{data.features.map((feature, index) => <div className="panel module-feature" key={feature}><span className="feature-check"><Check size={15} /></span><div><small>0{index + 1}</small><b>{feature}</b></div></div>)}</div></div><aside className="panel module-next"><span className="stat-icon blue"><Icon size={18} /></span><h3>Ready when you are</h3><p>Continue to a related workflow while this module is being configured for your organization.</p><button className="button button-primary full-button" onClick={clickAction}>{data.action}<ChevronRight size={16} /></button></aside></div><section className="panel module-note"><span><ShieldCheck size={18} /></span><div><b>Connected and secure by design</b><p>Careflow keeps your care teams and patient workflows in sync. Module data is protected with role-based access controls.</p></div></section></div>;
}

export default App;
