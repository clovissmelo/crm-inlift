"use client";

import {
  Activity,
  BookOpen,
  FileJson,
  KeyRound,
  ListTree,
  LogOut,
  PhoneCall,
  Terminal
} from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { INTEGRATION_3C_API_PREFIX } from "@/lib/integration-api/integration-3c-api-path";

type Props = {
  userName: string;
  userEmail: string;
};

const TILES = [
  {
    href: "/docs",
    label: "Documentação",
    hint: "Guia da API 3C em português\nReferência de endpoints e campos",
    icon: BookOpen
  },
  {
    href: `${INTEGRATION_3C_API_PREFIX}/openapi`,
    label: "OpenAPI",
    hint: "Esquema JSON para ferramentas\nAbre em nova aba (público)",
    icon: FileJson,
    external: true
  },
  {
    href: "/api-portal/teste",
    label: "Status e teste",
    hint: "Valida seu Bearer na API\nChamada automática GET /status",
    icon: Activity
  },
  {
    href: "/api-portal/simulador",
    label: "Simulador",
    hint: "Monte envio e recebimento HTTP\nValidação local antes de chamar",
    icon: Terminal
  },
  {
    href: "/api-portal/token",
    label: "Meu token",
    hint: "Bearer para chamadas automáticas\nCopie o token da integração",
    icon: KeyRound
  },
  {
    href: "/api-portal/catalogos",
    label: "Catálogos",
    hint: "IDs de fila, produtos e mais\nUsa o token da sua sessão",
    icon: ListTree
  },
  {
    href: "/api-portal/simulador?preset=ligacoes",
    label: "Ligações e fila",
    hint: "POST /ligacoes e fila no simulador\nModelos prontos para testar",
    icon: PhoneCall
  }
] as const;

export function ApiPortalHub({ userName, userEmail }: Props) {
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/api-portal/login" as Route);
    router.refresh();
  }

  return (
    <div className="api-portal__shell">
      <header className="api-portal__top">
        <div className="api-portal__brand">
          <p className="api-portal__eyebrow">api.inliftcrm.com.br</p>
          <h1 className="api-portal__title">Portal da integração</h1>
          <p className="api-portal__user">
            {userName} · {userEmail}
          </p>
        </div>
        <button type="button" className="api-portal__logout" onClick={() => void logout()}>
          <span className="sr-only">Sair</span>
          <LogOut size={16} style={{ verticalAlign: "middle", marginRight: 6 }} aria-hidden />
          Sair
        </button>
      </header>

      <nav aria-label="Atalhos do portal">
        <ul className="api-portal-tiles">
          {TILES.map((tile) => {
            const Icon = tile.icon;
            const className = "api-portal-tile";
            const inner = (
              <>
                <span className="api-portal-tile__icon">
                  <Icon size={26} strokeWidth={1.65} aria-hidden />
                </span>
                <span className="api-portal-tile__label">{tile.label}</span>
                <span className="api-portal-tile__hint">{tile.hint}</span>
              </>
            );
            if ("external" in tile && tile.external) {
              return (
                <li key={tile.label}>
                  <a className={className} href={tile.href} target="_blank" rel="noopener noreferrer">
                    {inner}
                  </a>
                </li>
              );
            }
            const [pathOnly, query] = tile.href.split("?");
            const href = (query ? (`${pathOnly}?${query}` as Route) : (tile.href as Route));
            return (
              <li key={tile.label}>
                <Link className={className} href={href}>
                  {inner}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}