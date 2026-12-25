import { useCallback, useEffect, useState } from "react";
import { cancelSweep, onSweepProgress, runEfficiencySweep } from "./api";
import type { NoticeKind } from "./components/ui";
import type { SweepEngine, SweepProgress, SweepRequest, SweepResult } from "./types";

export interface SweepState {
  running: boolean;
  cancelling: boolean;
  progress: SweepProgress | null;
  result: SweepResult | null;
  notice: { kind: NoticeKind; text: string } | null;
}

/** What the form holds, kept here so it survives changing tabs too. */
export interface SweepForm {
  engine: SweepEngine;
  endpoint: string;
  models: string[];
  model: string;
  steps: number;
  retention: number;
}

export const DEFAULT_ENDPOINT: Record<SweepEngine, string> = {
  ollama: "http://127.0.0.1:11434",
  openai: "http://127.0.0.1:1234",
};

const EMPTY_FORM: SweepForm = {
  engine: "ollama",
  endpoint: DEFAULT_ENDPOINT.ollama,
  models: [],
  model: "",
  steps: 5,
  retention: 97,
};

const IDLE: SweepState = { running: false, cancelling: false, progress: null, result: null, notice: null };

/** Lives in App, so a sweep keeps its progress while you look at other tabs. */
export function useSweep(onFinished: () => void) {
  const [state, setState] = useState(IDLE);
  const [form, setForm] = useState(EMPTY_FORM);
  const edit = useCallback((change: Partial<SweepForm>) => setForm((f) => ({ ...f, ...change })), []);

  useEffect(() => {
    const stop = onSweepProgress((progress) => setState((s) => ({ ...s, progress })));
    return () => {
      stop.then((off) => off()).catch(() => {});
    };
  }, []);

  const run = useCallback(
    async (req: SweepRequest) => {
      setState({ ...IDLE, running: true });
      try {
        const result = await runEfficiencySweep(req);
        setState({ ...IDLE, result });
      } catch (e) {
        const text = String(e);
        setState({ ...IDLE, notice: { kind: text.startsWith("Sweep cancelled") ? "ok" : "error", text } });
      }
      onFinished();
    },
    [onFinished]
  );

  const cancel = useCallback(() => {
    setState((s) => ({ ...s, cancelling: true }));
    cancelSweep().catch(() => {});
  }, []);

  const setNotice = useCallback(
    (notice: SweepState["notice"]) => setState((s) => ({ ...s, notice })),
    []
  );

  return { state, form, edit, run, cancel, setNotice };
}
