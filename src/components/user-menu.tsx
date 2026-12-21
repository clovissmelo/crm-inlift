"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { User } from "@/lib/types";

function displayFirstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function UserMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, []);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      /* segue para o login mesmo se a rede falhar */
    }
    setOpen(false);
    window.location.assign("/login");
  }

  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-menu-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="user-menu-dot" aria-hidden />
        <span className="user-menu-name">{displayFirstName(user.name)}</span>
      </button>
      {open ? (
        <div className="user-menu-panel" role="menu">
          <Link href="/perfil" role="menuitem" onClick={() => setOpen(false)}>
            Acessar perfil
          </Link>
          <Link href={"/meu-telefone" as Route} role="menuitem" onClick={() => setOpen(false)}>
            Meu telefone
          </Link>
          <button type="button" role="menuitem" disabled={loggingOut} onClick={() => void logout()}>
            {loggingOut ? "Saindo…" : "Sair do sistema"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
