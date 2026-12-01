import type { Metadata } from "next";
import "./api-portal.css";

export const metadata: Metadata = {
  title: "Portal API — Inlift CRM",
  description: "Login e atalhos da API de integração 3C"
};

export default function ApiPortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="api-portal">{children}</div>;
}