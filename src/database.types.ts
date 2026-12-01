export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      hospital_settings: {
        Row: {
          user_id: string | null;
          hospital_name: string;
          username: string;
          logo_data_url: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string | null;
          hospital_name: string;
          username: string;
          logo_data_url?: string;
          updated_at?: string;
        };
        Update: {
          hospital_name?: string;
          username?: string;
          logo_data_url?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      patients: {
        Row: {
          id: string;
          owner_id: string | null;
          name: string;
          age: number;
          gender: string;
          phone: string;
          email: string;
          blood_group: string;
          department: string;
          doctor: string;
          last_visit: string;
          status: string;
          diagnosis: string;
          allergies: string;
          created_at: string;
        };
        Insert: {
          id: string;
          owner_id?: string | null;
          name: string;
          age: number;
          gender: string;
          phone: string;
          email: string;
          blood_group: string;
          department: string;
          doctor: string;
          last_visit: string;
          status: string;
          diagnosis: string;
          allergies: string;
          created_at?: string;
        };
        Update: {
          name?: string;
          age?: number;
          gender?: string;
          phone?: string;
          email?: string;
          blood_group?: string;
          department?: string;
          doctor?: string;
          last_visit?: string;
          status?: string;
          diagnosis?: string;
          allergies?: string;
        };
        Relationships: [];
      };
      lab_orders: {
        Row: {
          invoice: string;
          owner_id: string | null;
          date: string;
          patient: string;
          phone: string;
          total: number;
          discount: number;
          items: Json;
          payment_method: string;
          payment: string;
          status: string;
          created_at: string;
        };
        Insert: {
          invoice: string;
          owner_id?: string | null;
          date: string;
          patient: string;
          phone: string;
          total: number;
          discount?: number;
          items?: Json;
          payment_method?: string;
          payment: string;
          status: string;
          created_at?: string;
        };
        Update: {
          date?: string;
          patient?: string;
          phone?: string;
          total?: number;
          discount?: number;
          items?: Json;
          payment_method?: string;
          payment?: string;
          status?: string;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          owner_id: string | null;
          patient_name: string;
          phone: string;
          age_years: number;
          age_months: number;
          age_days: number;
          gender: string;
          doctor: string;
          visit_date: string;
          consultation_type: string;
          fee: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          patient_name: string;
          phone: string;
          age_years?: number;
          age_months?: number;
          age_days?: number;
          gender?: string;
          doctor: string;
          visit_date: string;
          consultation_type: string;
          fee: number;
          created_at?: string;
        };
        Update: {
          patient_name?: string;
          phone?: string;
          age_years?: number;
          age_months?: number;
          age_days?: number;
          gender?: string;
          doctor?: string;
          visit_date?: string;
          consultation_type?: string;
          fee?: number;
        };
        Relationships: [];
      };
      doctors: {
        Row: {
          id: string;
          name: string;
          specialty: string;
          available: string;
          consultation_fee: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          specialty: string;
          available?: string;
          consultation_fee?: number;
          created_at?: string;
        };
        Update: {
          name?: string;
          specialty?: string;
          available?: string;
          consultation_fee?: number;
        };
        Relationships: [];
      };
      lab_services: {
        Row: {
          id: string;
          name: string;
          category: string;
          rate: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          category: string;
          rate: number;
          created_at?: string;
        };
        Update: {
          name?: string;
          category?: string;
          rate?: number;
        };
        Relationships: [];
      };
      expenses: {
        Row: {
          id: string;
          description: string;
          category: string;
          amount: number;
          spent_on: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          description: string;
          category: string;
          amount: number;
          spent_on: string;
          created_at?: string;
        };
        Update: {
          description?: string;
          category?: string;
          amount?: number;
          spent_on?: string;
        };
        Relationships: [];
      };
      bed_wards: {
        Row: {
          id: string;
          name: string;
          total_beds: number;
          occupied_beds: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          total_beds: number;
          occupied_beds: number;
          updated_at?: string;
        };
        Update: {
          name?: string;
          total_beds?: number;
          occupied_beds?: number;
          updated_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
