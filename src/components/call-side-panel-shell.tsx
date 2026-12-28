"use client";

import type { ReactNode } from "react";
import { PanelRightClose, PanelRightOpen, X } from "lucide-react";
import "./call-script-guide.css";

type Props = {
  title: string;
  meta?: string | null;
  ariaLabel: string;
  collapsed?: boolean;
  collapsedLabel: string;
  onCollapse?: () => void;
  onExpand?: () => void;
  /** Fecha o painel recolhido (X ao lado do botão). */
  onClose?: () => void;
  /** Ações no canto superior (ex.: voltar ao cenário no simulador). */
  headerActions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Dentro de coluna (ex.: teste ao lado do editor), sem overlay fixo. */
  embedded?: boolean;
};

export function CallSidePanelShell({
  title,
  meta,
  ariaLabel,
  collapsed,
  collapsedLabel,
  onCollapse,
  onExpand,
  onClose,
  headerActions,
  children,
  footer,
  embedded = false
}: Props) {
  if (collapsed) {
    return (
      <div className={embedded ? "call-script-collapsed call-script-collapsed--embedded" : "call-script-collapsed"}>
        <button type="button" className="btn btn-primary" onClick={onExpand} title={collapsedLabel}>
          <PanelRightOpen size={18} aria-hidden />
          {collapsedLabel}
        </button>
        {onClose ? (
          <button
            type="button"
            className="btn btn-icon-sm call-script-collapsed-close"
            onClick={onClose}
            title="Fechar"
            aria-label="Fechar simulador"
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {embedded ? null : <div className="call-script-backdrop" aria-hidden />}
      <aside
        className={embedded ? "call-script-panel call-script-panel--embedded" : "call-script-panel"}
        aria-label={ariaLabel}
      >
        <header className="call-script-panel-head">
          <div>
            <h2>{title}</h2>
            {meta ? <p className="call-script-panel-meta">{meta}</p> : null}
          </div>
          <div className="call-script-panel-head-actions">
            {headerActions}
            <button type="button" className="btn btn-icon-sm" onClick={onCollapse} title="Recolher painel">
              <PanelRightClose size={18} aria-hidden />
            </button>
          </div>
        </header>
        <div className="call-script-panel-body">{children}</div>
        {footer ? <footer className="call-script-panel-foot">{footer}</footer> : null}
      </aside>
    </>
  );
}
