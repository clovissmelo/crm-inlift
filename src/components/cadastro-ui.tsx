"use client";

import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";

export function CadastroPageHeader({
  title,
  description,
  onNew,
  newLabel = "Novo",
  headerActions
}: {
  title: string;
  description?: string;
  onNew: () => void;
  newLabel?: string;
  /** Botões à esquerda do primário (ex.: simulador). */
  headerActions?: ReactNode;
}) {
  return (
    <div className="cadastro-page-header">
      <div>
        <span className="sr-only">{title}</span>
        {description ? <p className="page-intro muted" style={{ marginBottom: description ? "0.75rem" : undefined }}>{description}</p> : null}
      </div>
      <div className="cadastro-page-header-actions">
        {headerActions}
        <button type="button" className="btn btn-primary" onClick={onNew}>
          {newLabel}
        </button>
      </div>
    </div>
  );
}

export function CadastroRowActions({
  onEdit,
  onDelete,
  canDelete,
  onTest
}: {
  onEdit: () => void;
  onDelete?: () => void | Promise<void>;
  canDelete?: boolean;
  onTest?: () => void;
}) {
  return (
    <div className="cadastro-list-actions cadastro-list-actions--inline">
      {onTest ? (
        <button type="button" className="btn btn-result-test" onClick={onTest}>
          <span className="btn-result-test-icon" aria-hidden>
            ▶
          </span>
          Testar
        </button>
      ) : null}
      <button type="button" className="btn" onClick={onEdit}>
        Editar
      </button>
      {canDelete && onDelete ? (
        <button
          type="button"
          className="btn btn-icon-sm btn-danger-outline"
          aria-label="Excluir"
          title="Excluir"
          onClick={() => void onDelete()}
        >
          <Trash2 size={16} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export async function requestCadastroDelete(itemLabel: string) {
  return window.confirm(`Excluir “${itemLabel}”? Esta ação não pode ser desfeita.`);
}

export function CadastroModal({
  open,
  title,
  onClose,
  children,
  wide,
  extraWide,
  panelClassName,
  rootClassName
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Modal largo para editores (ex.: fluxo de ligação). */
  extraWide?: boolean;
  /** Classes extras no painel (ex.: dial-picker-panel). */
  panelClassName?: string;
  /** Classes extras no overlay (ex.: empilhar acima de outro modal). */
  rootClassName?: string;
}) {
  if (!open) return null;

  const panelClass = extraWide
    ? " cadastro-modal-panel-extra-wide"
    : wide
      ? " cadastro-modal-panel-wide"
      : "";
  const extraPanel = panelClassName ? ` ${panelClassName}` : "";

  return (
    <div className={`cadastro-modal-root${rootClassName ? ` ${rootClassName}` : ""}`} role="presentation" onClick={onClose}>
      <div
        className={`cadastro-modal-panel${panelClass}${extraPanel}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cadastro-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cadastro-modal-head">
          <h2 id="cadastro-modal-title" style={{ margin: 0, fontSize: "1.125rem" }}>
            {title}
          </h2>
          <button type="button" className="btn cadastro-modal-close" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>
        <div className="cadastro-modal-body ui-scroll ui-scroll-elevated">{children}</div>
      </div>
    </div>
  );
}
