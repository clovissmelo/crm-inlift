"use client";

import { useState } from "react";
import { Api4comCallResultForm } from "@/components/api4com-call-result-modal";
import { CallScriptGuidePanel, type ActiveCallForScript } from "@/components/call-script-guide-panel";
import { CallSidePanelShell } from "@/components/call-side-panel-shell";
import type { Product } from "@/lib/types";

export type CallSessionPanelMode = "script" | "result";

type Props = {
  mode: CallSessionPanelMode;
  collapsed: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  activeCall: ActiveCallForScript | null;
  scriptBody: string | null;
  scriptReady?: boolean;
  onLogUpdated: (log: import("@/lib/call-script-log").CallScriptLogEntry[]) => void;
  resultCallId: number | null;
  products: Product[];
  onResultClose: () => void;
  onResultCompleted: () => void;
  onScriptFlowComplete?: () => void;
};

export function CallSessionSidePanel({
  mode,
  collapsed,
  onCollapse,
  onExpand,
  activeCall,
  scriptBody,
  scriptReady = true,
  onLogUpdated,
  resultCallId,
  products,
  onResultClose,
  onResultCompleted,
  onScriptFlowComplete
}: Props) {
  if (mode === "script" && activeCall) {
    return (
      <>
        <CallScriptGuidePanel
          call={activeCall}
          scriptBody={scriptBody}
          scriptReady={scriptReady}
          collapsed={collapsed}
          onCollapse={onCollapse}
          onExpand={onExpand}
          onLogUpdated={onLogUpdated}
          onScriptFlowComplete={onScriptFlowComplete}
        />
      </>
    );
  }

  if (mode === "result" && resultCallId != null) {
    return (
      <ResultSidePanel
        collapsed={collapsed}
        onCollapse={onCollapse}
        onExpand={onExpand}
        resultCallId={resultCallId}
        products={products}
        onResultClose={onResultClose}
        onResultCompleted={onResultCompleted}
      />
    );
  }

  return null;
}

function ResultSidePanel({
  collapsed,
  onCollapse,
  onExpand,
  resultCallId,
  products,
  onResultClose,
  onResultCompleted
}: {
  collapsed: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  resultCallId: number;
  products: Product[];
  onResultClose: () => void;
  onResultCompleted: () => void;
}) {
  const [title, setTitle] = useState("COMPLEMENTO DE REGISTRO");
  return (
      <CallSidePanelShell
        title={title}
        ariaLabel={title}
        collapsed={collapsed}
        collapsedLabel={title}
        onCollapse={onCollapse}
        onExpand={onExpand}
      >
        <Api4comCallResultForm
          callId={resultCallId}
          active
          layout="panel"
          products={products}
          onClose={onResultClose}
          onCompleted={onResultCompleted}
          onModalTitleChange={setTitle}
        />
      </CallSidePanelShell>
  );
}
