import type { LeadQualification } from "@/lib/lead-qualification";

export type UserRole = "bdr" | "product_owner" | "manager" | "admin";
export type UserStatus = "active" | "inactive";
export type ContactVerification = "unverified" | "confirmed" | "invalid_number" | "wrong_contact";
export type ProductStatus = "active" | "inactive";

export type User = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  photo_path: string | null;
  status: UserStatus;
  roles: UserRole[];
  api4com_extension?: string | null;
  /** Indica token pessoal salvo; o valor nunca é enviado ao navegador. */
  has_api4com_api_token?: boolean;
  /** Indica senha SIP salva (discador embutido); o valor nunca é enviado ao navegador. */
  has_api4com_sip_password?: boolean;
  created_at: string;
  last_access_at: string | null;
  /** Perfis de acesso ao menu (Admin → Usuários). */
  access_profile_ids?: number[];
  /** Admin exige nova senha no próximo acesso. */
  must_change_password?: boolean;
};

export type Company = {
  id: number;
  name: string;
  legal_name: string | null;
  cnpj: string | null;
  responsible_user_id: number | null;
  responsible_name: string | null;
  status: ProductStatus;
};

export type Product = {
  id: number;
  name: string;
  description: string | null;
  status: ProductStatus;
  uses_proposal: boolean;
  company_id: number;
  company_name: string | null;
  responsible_user_ids: number[];
  lead_gen_segment_slug: string | null;
  lead_gen_flow_id: number | null;
  lead_gen_segment_label?: string | null;
  lead_gen_flow_name?: string | null;
};

export type ClientListItem = {
  id: number;
  cnpj: string | null;
  legal_name: string | null;
  trade_name: string | null;
  segment: string | null;
  city: string | null;
  uf: string | null;
  bdr_user_id: number | null;
  bdr_name: string | null;
  lead_qualification: LeadQualification;
  has_mobile: boolean;
  has_landline: boolean;
  has_verified_phone: boolean;
  product_ids: number[];
  has_approach: boolean;
  is_official_client?: boolean;
};

export const ROLE_LABELS: Record<UserRole, string> = {
  bdr: "BDR",
  product_owner: "Responsável por produto/empresa",
  manager: "Gestor",
  admin: "Administrador"
};

export const VERIFICATION_LABELS: Record<ContactVerification, string> = {
  unverified: "Não verificado",
  confirmed: "Confirmado",
  invalid_number: "Número inválido",
  wrong_contact: "Contato incorreto"
};
