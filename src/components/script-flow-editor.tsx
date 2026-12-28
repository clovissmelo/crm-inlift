"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, GripVertical, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { TemplatePlaceholderHelp } from "@/components/template-placeholder-help";
import {
  DEFAULT_CAPTURE_FIELDS,
  contactRegisterFields,
  defaultEmptyCallFlow,
  draftsToScreenFlow,
  ensureInternalScreenIds,
  newScreenBlock,
  parseCallScriptBody,
  screenFlowToDrafts,
  SCRIPT_BLOCK_LABELS,
  serializeCallScriptFlow,
  type ScriptFlowCaptureField,
  type ScriptScreenBlock,
  type ScriptScreenDraft
} from "@/lib/script-flow";
import "./script-flow-editor.css";

type Props = {
  body: string;
  onBodyChange: (body: string) => void;
  /** Abordagens: abre/fecha simulador ao lado do editor. */
  onStepMetaChange?: (current: number, total: number) => void;
  moreOptionsExtra?: ReactNode;
};

function newInternalScreenId(existing: ScriptScreenDraft[]) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = `scr_${Math.random().toString(36).slice(2, 10)}`;
    if (!existing.some((s) => s.id === id)) return id;
  }
  return `scr_${Date.now()}`;
}

function blockShortLabel(kind: ScriptScreenBlock["kind"]) {
  return SCRIPT_BLOCK_LABELS[kind].split(" (")[0];
}

export function ScriptFlowEditor({
  body,
  onBodyChange,
  onStepMetaChange,
  moreOptionsExtra
}: Props) {
  const parsed = useMemo(() => parseCallScriptBody(body), [body]);
  const [drafts, setDrafts] = useState<ScriptScreenDraft[]>(() => {
    const base = parsed ? screenFlowToDrafts(parsed) : screenFlowToDrafts(defaultEmptyCallFlow());
    return ensureInternalScreenIds(base);
  });
  const [selectedId, setSelectedId] = useState<string | null>(drafts[0]?.id ?? null);
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [dropBlockId, setDropBlockId] = useState<string | null>(null);
  const [dragStepId, setDragStepId] = useState<string | null>(null);
  const [dropStepId, setDropStepId] = useState<string | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [stepMenuOpen, setStepMenuOpen] = useState(false);

  useEffect(() => {
    if (drafts.length === 0) return;
    onBodyChange(serializeCallScriptFlow(draftsToScreenFlow(drafts)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts]);

  const selected = drafts.find((d) => d.id === selectedId) ?? drafts[0] ?? null;
  const screenIds = drafts.map((d) => d.id);
  const selectedOrder = selected ? drafts.findIndex((d) => d.id === selected.id) + 1 : 1;
  const navMode = selected?.navigation.mode ?? "sequential";
  const speechBlock = selected?.blocks.find((b) => b.kind === "text") ?? null;
  const actionBlocks = selected ? selected.blocks.filter((b) => b.id !== speechBlock?.id) : [];

  useEffect(() => {
    onStepMetaChange?.(selected ? selectedOrder : 0, drafts.length);
  }, [selected, selectedOrder, drafts.length, onStepMetaChange]);

  useEffect(() => {
    setStepMenuOpen(false);
    setActionsOpen(actionBlocks.length > 0);
    setMoreOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  function updateSelected(patch: Partial<ScriptScreenDraft>) {
    if (!selected) return;
    setDrafts((list) => list.map((d) => (d.id === selected.id ? { ...d, ...patch } : d)));
  }

  function updateBlock(blockId: string, patch: Partial<ScriptScreenBlock>) {
    if (!selected) return;
    setDrafts((list) =>
      list.map((d) => {
        if (d.id !== selected.id) return d;
        return {
          ...d,
          blocks: d.blocks.map((b) => (b.id === blockId ? ({ ...b, ...patch } as ScriptScreenBlock) : b))
        };
      })
    );
  }

  function removeBlock(blockId: string) {
    if (!selected) return;
    updateSelected({ blocks: selected.blocks.filter((b) => b.id !== blockId) });
  }

  function reorderBlocks(fromId: string, toId: string) {
    if (!selected || fromId === toId) return;
    setDrafts((list) =>
      list.map((d) => {
        if (d.id !== selected.id) return d;
        const fromIdx = d.blocks.findIndex((b) => b.id === fromId);
        const toIdx = d.blocks.findIndex((b) => b.id === toId);
        if (fromIdx < 0 || toIdx < 0) return d;
        const blocks = [...d.blocks];
        const [item] = blocks.splice(fromIdx, 1);
        blocks.splice(toIdx, 0, item!);
        return { ...d, blocks };
      })
    );
  }

  function addBlock(kind: ScriptScreenBlock["kind"]) {
    if (!selected) return;
    updateSelected({ blocks: [...selected.blocks, newScreenBlock(kind)] });
    setActionsOpen(true);
  }

  function moveScreenToOrder(internalId: string, targetOrder: number) {
    setDrafts((list) => {
      const fromIdx = list.findIndex((d) => d.id === internalId);
      if (fromIdx < 0) return list;
      const toIdx = Math.max(0, Math.min(list.length - 1, targetOrder - 1));
      if (fromIdx === toIdx) return list;
      const copy = [...list];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, item!);
      return copy;
    });
  }

  function moveScreenBefore(fromId: string, toId: string) {
    if (fromId === toId) return;
    setDrafts((list) => {
      const fromIdx = list.findIndex((d) => d.id === fromId);
      const toIdx = list.findIndex((d) => d.id === toId);
      if (fromIdx < 0 || toIdx < 0) return list;
      const copy = [...list];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, item!);
      return copy;
    });
  }

  function addScreen() {
    const id = newInternalScreenId(drafts);
    const next: ScriptScreenDraft = {
      id,
      title: `Etapa ${drafts.length + 1}`,
      blocks: [newScreenBlock("text")],
      navigation: { mode: "sequential", next: null }
    };
    setDrafts((list) => {
      if (list.length === 0) return [next];
      const updated = list.map((d, i) => {
        if (i !== list.length - 1) return d;
        if (d.navigation.mode === "sequential" && (d.navigation.next == null || d.navigation.next === "")) {
          return { ...d, navigation: { mode: "sequential" as const, next: id } };
        }
        return d;
      });
      return [...updated, next];
    });
    setSelectedId(id);
  }

  function removeScreen(id: string) {
    setDrafts((list) => {
      const next = list.filter((d) => d.id !== id);
      for (const d of next) {
        if (d.navigation.mode === "sequential" && d.navigation.next === id) {
          d.navigation = { mode: "sequential", next: null };
        }
        if (d.navigation.mode === "branch") {
          d.navigation = {
            ...d.navigation,
            choices: d.navigation.choices.map((c) => (c.next === id ? { ...c, next: null } : c))
          };
        }
      }
      return next;
    });
    if (selectedId === id) setSelectedId(drafts.find((d) => d.id !== id)?.id ?? null);
  }

  function screenLabel(id: string) {
    const idx = drafts.findIndex((x) => x.id === id);
    const d = idx >= 0 ? drafts[idx] : undefined;
    const title = d?.title?.trim() || "Etapa";
    return idx >= 0 ? `${idx + 1}. ${title}` : title;
  }

  function sequentialNextSelectValue(d: ScriptScreenDraft, index: number): string {
    if (d.navigation.mode !== "sequential") return "";
    if (d.navigation.nextIsEnd) return "";
    if (d.navigation.next) return d.navigation.next;
    const implicit = index < drafts.length - 1 ? drafts[index + 1]!.id : "";
    return implicit;
  }

  function sequentialNavPatch(
    patch: Partial<{ next: string | null; nextIsEnd: boolean; allow_skip: boolean }>
  ) {
    if (!selected) return;
    const prev =
      selected.navigation.mode === "sequential"
        ? selected.navigation
        : { mode: "sequential" as const, next: null as string | null };
    updateSelected({
      navigation: {
        mode: "sequential",
        next: patch.next !== undefined ? patch.next : prev.next,
        ...(patch.nextIsEnd !== undefined
          ? patch.nextIsEnd
            ? { nextIsEnd: true }
            : {}
          : prev.nextIsEnd
            ? { nextIsEnd: true }
            : {}),
        ...(patch.allow_skip !== undefined
          ? patch.allow_skip
            ? { allow_skip: true }
            : {}
          : prev.allow_skip
            ? { allow_skip: true }
            : {})
      }
    });
  }

  function setSpeech(content: string) {
    if (!selected) return;
    if (speechBlock) {
      updateBlock(speechBlock.id, { content });
      return;
    }
    const block = newScreenBlock("text");
    if (block.kind !== "text") return;
    updateSelected({ blocks: [{ ...block, content }, ...selected.blocks] });
  }

  function setNavigationMode(mode: "sequential" | "branch") {
    if (!selected) return;
    if (mode === "branch") {
      const spoken = speechBlock?.kind === "text" ? speechBlock.content.trim() : "";
      updateSelected({
        navigation: {
          mode: "branch",
          question:
            selected.navigation.mode === "branch"
              ? selected.navigation.question
              : spoken || "Como seguir?",
          choices:
            selected.navigation.mode === "branch"
              ? selected.navigation.choices
              : [
                  { label: "Sim", next: null },
                  { label: "Não", next: null }
                ]
        }
      });
    } else {
      const prev = selected.navigation.mode === "sequential" ? selected.navigation : null;
      updateSelected({
        navigation: {
          mode: "sequential",
          next: prev?.next ?? null,
          ...(prev?.nextIsEnd ? { nextIsEnd: true } : {}),
          ...(prev?.allow_skip ? { allow_skip: true } : {})
        }
      });
    }
  }

  function renderBlockCard(block: ScriptScreenBlock) {
    const canReorder = actionBlocks.length >= 2;
    const isDropTarget = dropBlockId === block.id && dragBlockId !== block.id;
    return (
      <div
        key={block.id}
        className={`roteiro-block${isDropTarget ? " roteiro-block--drop" : ""}${dragBlockId === block.id ? " roteiro-block--dragging" : ""}`}
        onDragOver={(e) => {
          if (!canReorder || !dragBlockId || dragBlockId === block.id) return;
          e.preventDefault();
          setDropBlockId(block.id);
        }}
        onDragLeave={() => {
          if (dropBlockId === block.id) setDropBlockId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const from = e.dataTransfer.getData("text/plain") || dragBlockId;
          if (from && from !== block.id) reorderBlocks(from, block.id);
          setDragBlockId(null);
          setDropBlockId(null);
        }}
      >
        <div className="roteiro-block-head">
          <div className="roteiro-block-title">
            {canReorder ? (
              <button
                type="button"
                className="roteiro-icon-btn"
                draggable
                title="Arrastar para reordenar"
                aria-label="Arrastar bloco para reordenar"
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", block.id);
                  e.dataTransfer.effectAllowed = "move";
                  setDragBlockId(block.id);
                }}
                onDragEnd={() => {
                  setDragBlockId(null);
                  setDropBlockId(null);
                }}
              >
                <GripVertical size={16} aria-hidden />
              </button>
            ) : null}
            <strong>{blockShortLabel(block.kind)}</strong>
          </div>
          <button type="button" className="roteiro-icon-btn" title="Remover" onClick={() => removeBlock(block.id)}>
            <Trash2 size={14} />
          </button>
        </div>
        {block.kind === "text" ? (
          <textarea
            className="textarea roteiro-speech"
            rows={3}
            value={block.content}
            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
          />
        ) : null}
        {block.kind === "notes" ? (
          <>
            <p className="muted roteiro-hint">
              Campos salvos na ligação e no complemento de registro. Vínculo Nome/Cargo preenche o registro final.
            </p>
            {(block.fields ?? DEFAULT_CAPTURE_FIELDS).map((field, idx) => (
              <div key={idx} className="roteiro-capture-row">
                <input
                  className="input"
                  aria-label="Rótulo"
                  value={field.label}
                  onChange={(e) => {
                    const fields = [...(block.fields ?? DEFAULT_CAPTURE_FIELDS)];
                    fields[idx] = { ...fields[idx]!, label: e.target.value };
                    updateBlock(block.id, { fields });
                  }}
                />
                <select
                  className="select"
                  aria-label="Vínculo"
                  value={field.key === "nome" ? "nome" : field.key === "cargo" ? "cargo" : ""}
                  onChange={(e) => {
                    const fields = [...(block.fields ?? DEFAULT_CAPTURE_FIELDS)];
                    const link = e.target.value;
                    const base = fields[idx]!;
                    if (link === "nome") {
                      fields[idx] = { ...base, key: "nome", label: base.label || "Nome", input: "text" };
                    } else if (link === "cargo") {
                      fields[idx] = {
                        ...base,
                        key: "cargo",
                        label: base.label || "Função / cargo",
                        input: "text"
                      };
                    } else {
                      fields[idx] = {
                        ...base,
                        key: base.key === "nome" || base.key === "cargo" ? `campo_${idx + 1}` : base.key
                      };
                    }
                    updateBlock(block.id, { fields });
                  }}
                >
                  <option value="">Campo livre</option>
                  <option value="nome">Nome (complemento)</option>
                  <option value="cargo">Cargo (complemento)</option>
                </select>
                <select
                  className="select"
                  aria-label="Tipo"
                  value={field.input ?? "text"}
                  onChange={(e) => {
                    const fields = [...(block.fields ?? DEFAULT_CAPTURE_FIELDS)];
                    fields[idx] = {
                      ...fields[idx]!,
                      input: e.target.value as ScriptFlowCaptureField["input"]
                    };
                    updateBlock(block.id, { fields });
                  }}
                >
                  <option value="text">Texto</option>
                  <option value="tel">Telefone</option>
                  <option value="textarea">Texto longo</option>
                </select>
                <button
                  type="button"
                  className="roteiro-icon-btn"
                  onClick={() => {
                    const fields = (block.fields ?? DEFAULT_CAPTURE_FIELDS).filter((_, i) => i !== idx);
                    updateBlock(block.id, {
                      fields: fields.length ? fields : [...DEFAULT_CAPTURE_FIELDS]
                    });
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="roteiro-text-btn"
              onClick={() =>
                updateBlock(block.id, {
                  fields: [
                    ...(block.fields ?? DEFAULT_CAPTURE_FIELDS),
                    {
                      key: `campo_${(block.fields?.length ?? 3) + 1}`,
                      label: "Novo campo",
                      input: "text"
                    }
                  ]
                })
              }
            >
              + Campo
            </button>
          </>
        ) : null}
        {block.kind === "contact_register" ? (
          <>
            <p className="muted roteiro-hint">
              Na ligação, lista os contatos já cadastrados e a opção de cadastrar um novo.
            </p>
            {contactRegisterFields(block).map((field) => (
              <div key={field.key} className="roteiro-capture-row roteiro-capture-row--contact">
                <input
                  className="input"
                  aria-label={`Rótulo ${field.key}`}
                  value={field.label}
                  onChange={(e) => {
                    const fields = contactRegisterFields(block).map((f) =>
                      f.key === field.key ? { ...f, label: e.target.value } : f
                    );
                    updateBlock(block.id, { fields });
                  }}
                />
                <input
                  className="input"
                  aria-label={`Placeholder ${field.key}`}
                  placeholder="Placeholder"
                  value={field.placeholder ?? ""}
                  onChange={(e) => {
                    const fields = contactRegisterFields(block).map((f) =>
                      f.key === field.key ? { ...f, placeholder: e.target.value } : f
                    );
                    updateBlock(block.id, { fields });
                  }}
                />
              </div>
            ))}
            <label className="label">Tag no cadastro</label>
            <input
              className="input"
              value={block.contact_profile_tag ?? "PERFIL DECISOR"}
              maxLength={80}
              onChange={(e) => updateBlock(block.id, { contact_profile_tag: e.target.value })}
            />
          </>
        ) : null}
        {block.kind === "schedule_meeting" || block.kind === "schedule_return" ? (
          <input
            className="input"
            value={block.prompt ?? ""}
            placeholder={block.kind === "schedule_meeting" ? "Data e hora da reunião" : "Data e hora do retorno"}
            onChange={(e) => updateBlock(block.id, { prompt: e.target.value })}
          />
        ) : null}
      </div>
    );
  }

  const actionSummary = actionBlocks.length
    ? actionBlocks.map((b) => blockShortLabel(b.kind)).join(", ")
    : "Nenhuma";

  return (
    <div className="roteiro-editor">
      <div className="roteiro-layout">
        <aside className="roteiro-steps">
          <div className="roteiro-steps-head">
            <span>Etapas</span>
            <button type="button" className="roteiro-icon-btn" onClick={addScreen} title="Nova etapa" aria-label="Nova etapa">
              <Plus size={16} />
            </button>
          </div>
          <ul className="roteiro-steps-list">
            {drafts.map((d, i) => (
              <li
                key={d.id}
                className={dropStepId === d.id && dragStepId !== d.id ? "roteiro-step--drop" : undefined}
                onDragOver={(e) => {
                  if (!dragStepId || dragStepId === d.id) return;
                  e.preventDefault();
                  setDropStepId(d.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = e.dataTransfer.getData("text/plain") || dragStepId;
                  if (from) moveScreenBefore(from, d.id);
                  setDragStepId(null);
                  setDropStepId(null);
                }}
              >
                <button
                  type="button"
                  className={`roteiro-step${selected?.id === d.id ? " roteiro-step--active" : ""}`}
                  onClick={() => setSelectedId(d.id)}
                >
                  <span
                    className="roteiro-step-grip"
                    draggable
                    title="Arrastar etapa"
                    onClick={(e) => e.stopPropagation()}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", d.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragStepId(d.id);
                    }}
                    onDragEnd={() => {
                      setDragStepId(null);
                      setDropStepId(null);
                    }}
                  >
                    <GripVertical size={14} aria-hidden />
                  </span>
                  <span className="roteiro-step-num">{i + 1}</span>
                  <span className="roteiro-step-title">{d.title.trim() || d.id}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="roteiro-add-step" onClick={addScreen}>
            <Plus size={14} /> Adicionar etapa
          </button>
        </aside>

        {selected ? (
          <div className="roteiro-panel">
            <div className="roteiro-field">
              <label className="label" htmlFor="script-screen-title">
                Nome da etapa
              </label>
              <div className="roteiro-name-row">
                <input
                  id="script-screen-title"
                  className="input"
                  value={selected.title}
                  onChange={(e) => updateSelected({ title: e.target.value })}
                />
                <div className="roteiro-step-menu">
                  <button
                    type="button"
                    className="roteiro-icon-btn"
                    aria-label="Opções da etapa"
                    aria-expanded={stepMenuOpen}
                    onClick={() => setStepMenuOpen((v) => !v)}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {stepMenuOpen ? (
                    <div className="roteiro-step-menu-pop">
                      <button
                        type="button"
                        onClick={() => {
                          setStepMenuOpen(false);
                          removeScreen(selected.id);
                        }}
                      >
                        Excluir etapa
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="roteiro-field">
              <div className="label-with-help">
                <label className="label" htmlFor="script-screen-speech">
                  O que dizer
                </label>
                <TemplatePlaceholderHelp showFlowNote />
              </div>
              <textarea
                id="script-screen-speech"
                className="textarea roteiro-speech"
                rows={4}
                value={speechBlock?.kind === "text" ? speechBlock.content : ""}
                onChange={(e) => setSpeech(e.target.value)}
              />
            </div>

            <div className="roteiro-field">
              <span className="label">Como continuar?</span>
              <div className="roteiro-mode" role="group" aria-label="Como continuar">
                <button
                  type="button"
                  className={navMode === "sequential" ? "roteiro-mode-btn roteiro-mode-btn--on" : "roteiro-mode-btn"}
                  onClick={() => setNavigationMode("sequential")}
                >
                  Próxima etapa
                </button>
                <button
                  type="button"
                  className={navMode === "branch" ? "roteiro-mode-btn roteiro-mode-btn--on" : "roteiro-mode-btn"}
                  onClick={() => setNavigationMode("branch")}
                >
                  Conforme a resposta
                </button>
              </div>
            </div>

            {navMode === "sequential" ? (
              <div className="roteiro-field">
                <label className="label" htmlFor="script-screen-next">
                  Ir para
                </label>
                <select
                  id="script-screen-next"
                  className="select"
                  value={
                    selected.navigation.mode === "sequential"
                      ? sequentialNextSelectValue(selected, selectedOrder - 1)
                      : ""
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) {
                      sequentialNavPatch({ next: null, nextIsEnd: true });
                      return;
                    }
                    sequentialNavPatch({ next: v, nextIsEnd: false });
                  }}
                >
                  <option value="">Fim do roteiro</option>
                  {screenIds
                    .filter((id) => id !== selected.id)
                    .map((id) => (
                      <option key={id} value={id}>
                        {screenLabel(id)}
                      </option>
                    ))}
                </select>
              </div>
            ) : selected.navigation.mode === "branch" ? (
              <div className="roteiro-branch">
                <div className="roteiro-branch-head">
                  <span>Resposta</span>
                  <span aria-hidden />
                  <span>Ir para</span>
                  <span aria-hidden />
                </div>
                {selected.navigation.choices.map((choice, idx) => {
                  const branchNav = selected.navigation.mode === "branch" ? selected.navigation : null;
                  if (!branchNav) return null;
                  return (
                    <div key={idx} className="roteiro-branch-row">
                      <input
                        className="input"
                        aria-label={`Resposta ${idx + 1}`}
                        value={choice.label}
                        onChange={(e) => {
                          const choices = [...branchNav.choices];
                          choices[idx] = { ...choices[idx]!, label: e.target.value };
                          updateSelected({
                            navigation: { mode: "branch", question: branchNav.question, choices }
                          });
                        }}
                      />
                      <span className="roteiro-branch-arrow" aria-hidden>
                        →
                      </span>
                      <select
                        className="select"
                        aria-label={`Ir para resposta ${idx + 1}`}
                        value={choice.next ?? ""}
                        onChange={(e) => {
                          const choices = [...branchNav.choices];
                          choices[idx] = { ...choices[idx]!, next: e.target.value || null };
                          updateSelected({
                            navigation: { mode: "branch", question: branchNav.question, choices }
                          });
                        }}
                      >
                        <option value="">Fim do roteiro</option>
                        {screenIds
                          .filter((id) => id !== selected.id)
                          .map((id) => (
                            <option key={id} value={id}>
                              {screenLabel(id)}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="roteiro-icon-btn"
                        aria-label="Remover resposta"
                        onClick={() => {
                          const choices = branchNav.choices.filter((_, i) => i !== idx);
                          updateSelected({
                            navigation: { mode: "branch", question: branchNav.question, choices }
                          });
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="roteiro-text-btn"
                  onClick={() => {
                    if (selected.navigation.mode !== "branch") return;
                    updateSelected({
                      navigation: {
                        mode: "branch",
                        question: selected.navigation.question,
                        choices: [...selected.navigation.choices, { label: "Nova resposta", next: null }]
                      }
                    });
                  }}
                >
                  <Plus size={14} /> Adicionar resposta
                </button>
              </div>
            ) : null}

            <div className="roteiro-fold">
              <button type="button" className="roteiro-fold-btn" onClick={() => setActionsOpen((v) => !v)}>
                <ChevronDown size={16} className={actionsOpen ? "roteiro-fold-chevron--open" : undefined} />
                <span>Ações nesta etapa</span>
                <span className="muted">{actionSummary}</span>
              </button>
              {actionsOpen ? (
                <div className="roteiro-fold-body">
                  <div className="roteiro-add-actions">
                    {(Object.keys(SCRIPT_BLOCK_LABELS) as ScriptScreenBlock["kind"][])
                      .filter((kind) => kind !== "text" || !speechBlock)
                      .map((kind) => (
                        <button key={kind} type="button" className="roteiro-chip" onClick={() => addBlock(kind)}>
                          + {blockShortLabel(kind)}
                        </button>
                      ))}
                    {speechBlock ? (
                      <button type="button" className="roteiro-chip" onClick={() => addBlock("text")}>
                        + Texto extra
                      </button>
                    ) : null}
                  </div>
                  {actionBlocks.length === 0 ? (
                    <p className="muted roteiro-hint">Nenhuma ação nesta etapa. O operador só vê o texto acima.</p>
                  ) : (
                    actionBlocks.map((block) => renderBlockCard(block))
                  )}
                </div>
              ) : null}
            </div>

            <div className="roteiro-fold">
              <button type="button" className="roteiro-fold-btn" onClick={() => setMoreOpen((v) => !v)}>
                <ChevronDown size={16} className={moreOpen ? "roteiro-fold-chevron--open" : undefined} />
                <span>Mais opções</span>
              </button>
              {moreOpen ? (
                <div className="roteiro-fold-body">
                  {moreOptionsExtra}
                  <div className="roteiro-field">
                    <label className="label" htmlFor="script-screen-order">
                      Ordem
                    </label>
                    <input
                      id="script-screen-order"
                      className="input"
                      type="number"
                      min={1}
                      max={drafts.length}
                      value={selectedOrder}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) moveScreenToOrder(selected.id, Math.round(n));
                      }}
                    />
                  </div>
                  {navMode === "sequential" ? (
                    <label className="roteiro-check">
                      <input
                        type="checkbox"
                        checked={
                          selected.navigation.mode === "sequential" && Boolean(selected.navigation.allow_skip)
                        }
                        onChange={(e) => sequentialNavPatch({ allow_skip: e.target.checked })}
                      />
                      <span>Permitir pular esta etapa</span>
                    </label>
                  ) : selected.navigation.mode === "branch" ? (
                    <>
                      <div className="roteiro-field">
                        <label className="label" htmlFor="script-branch-question">
                          Pergunta na ligação
                        </label>
                        <input
                          id="script-branch-question"
                          className="input"
                          value={selected.navigation.question}
                          onChange={(e) => {
                            const nav = selected.navigation;
                            if (nav.mode !== "branch") return;
                            updateSelected({
                              navigation: { mode: "branch", question: e.target.value, choices: nav.choices }
                            });
                          }}
                        />
                      </div>
                      <p className="muted roteiro-hint">Contato preenchido no registro, conforme a resposta.</p>
                      {selected.navigation.choices.map((choice, idx) => {
                        const branchNav = selected.navigation.mode === "branch" ? selected.navigation : null;
                        if (!branchNav) return null;
                        return (
                          <div key={idx} className="roteiro-contact-map">
                            <span>{choice.label || `Resposta ${idx + 1}`}</span>
                            <select
                              className="select"
                              aria-label={`Contato no registro para ${choice.label || idx + 1}`}
                              value={choice.contact_layer ?? ""}
                              onChange={(e) => {
                                const choices = [...branchNav.choices];
                                const v = e.target.value;
                                choices[idx] = {
                                  ...choices[idx]!,
                                  contact_layer:
                                    v === "decisor" || v === "outra" || v === "ninguem" ? v : undefined
                                };
                                updateSelected({
                                  navigation: { mode: "branch", question: branchNav.question, choices }
                                });
                              }}
                            >
                              <option value="">Não preencher</option>
                              <option value="decisor">Decisor</option>
                              <option value="outra">Outra pessoa</option>
                              <option value="ninguem">Ninguém</option>
                            </select>
                          </div>
                        );
                      })}
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="muted roteiro-empty">Adicione uma etapa para começar o roteiro.</p>
        )}
      </div>
    </div>
  );
}
