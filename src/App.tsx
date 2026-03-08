// src/App.tsx
import { useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";

const CLIPBOARD_EVENT_NAME = "clipboard_update";
const RUN_POWERSHELL_COMMAND = "run_powershell";

type ClipboardPayload = {
  text: string;
  length?: number;
};

type HistoryItem = {
  id: string;
  text: string;
  createdAt: string;
  isCandidate: boolean;
  autoExecuted?: boolean;
  executionStatus?: "idle" | "running" | "success" | "error";
  executionResult?: string;
};

type RunPowerShellResult = [string, string, number, number];

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeClipboardText(text: string): string {
  return (text ?? "").replace(/\r\n/g, "\n").trim();
}

function isLikelyPowerShellErrorOutput(text: string): boolean {
  const value = normalizeClipboardText(text);

  if (!value) return false;

  const hasDiagnosticMarkers =
    /CategoryInfo\s*:/i.test(value) ||
    /FullyQualifiedErrorId\s*:/i.test(value) ||
    /ParentContainsErrorRecordException/i.test(value) ||
    /ParserError/i.test(value);

  const hasPowerShellLocation =
    /^En\s+.+Carácter\s*:/im.test(value) ||
    /^En\s+.+CarÃ¡cter\s*:/im.test(value) ||
    /^At\s+.+char\s*:/im.test(value);

  const hasErrorExcerpt = /^\+\s/m.test(value);

  const startsLikeCmdletError =
    /^[A-Za-z][A-Za-z0-9-]*\s*:\s/m.test(value) && hasDiagnosticMarkers;

  return (
    startsLikeCmdletError ||
    (hasPowerShellLocation && hasErrorExcerpt) ||
    (hasDiagnosticMarkers && hasErrorExcerpt)
  );
}

function isPowerShellCandidate(text: string): boolean {
  const value = normalizeClipboardText(text);
  if (!value) return false;
  if (isLikelyPowerShellErrorOutput(value)) return false;

  const patterns: RegExp[] = [
    /^PS\s*>/i,
    /^powershell(?:\.exe)?\b/i,
    /^pwsh(?:\.exe)?\b/i,
    /^Get-/i,
    /^Set-/i,
    /^New-/i,
    /^Remove-/i,
    /^Start-/i,
    /^Stop-/i,
    /^Copy-/i,
    /^Move-/i,
    /^Test-/i,
    /^Select-/i,
    /^Where-Object\b/i,
    /^ForEach-Object\b/i,
    /^Invoke-/i,
    /^Write-/i,
    /^Clear-/i,
    /^cd\b/i,
    /^ls\b/i,
    /^dir\b/i,
    /^cat\b/i,
    /^type\b/i,
    /^ni\b/i,
    /^gi\b/i,
    /^gc\b/i,
    /^sc\b/i,
    /^mkdir\b/i,
    /^echo\b/i,
    /^\$[a-z_][a-z0-9_]*/i,
    /^\.\//i,
    /^\.\\/i,
  ];

  return patterns.some((pattern) => pattern.test(value));
}

function normalizeCommand(text: string): string {
  let normalized = text.trim();
  normalized = normalized.replace(/^PS\s*> ?/gim, "").trim();

  if (normalized.startsWith("```powershell") && normalized.endsWith("```")) {
    normalized = normalized
      .replace(/^```powershell/i, "")
      .replace(/```$/, "")
      .trim();
  }

  if (normalized.startsWith("```") && normalized.endsWith("```")) {
    normalized = normalized.replace(/^```/i, "").replace(/```$/, "").trim();
  }

  return normalized;
}

function formatRunResult(result: RunPowerShellResult): string {
  const [stdout, stderr, exitCode, durationMs] = result;
  const parts: string[] = [];

  if (stdout?.trim()) parts.push(stdout.trim());
  if (stderr?.trim()) parts.push(stderr.trim());

  parts.push(`Exit code: ${exitCode}`);
  parts.push(`Duration ms: ${durationMs}`);

  return parts.join("\n\n").trim();
}

function getClipboardOutputText(result: RunPowerShellResult): string {
  const [stdout, stderr] = result;

  if (stdout?.trim()) return stdout.trim();
  if (stderr?.trim()) return stderr.trim();

  return "";
}

function escapeForPowerShellSingleQuotedString(text: string): string {
  return text.replace(/'/g, "''");
}

export default function App() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selectedCommand, setSelectedCommand] = useState<string>("");
  const [autoRun, setAutoRun] = useState<boolean>(false);
  const [isExecutingManual, setIsExecutingManual] = useState<boolean>(false);
  const [lastOutput, setLastOutput] = useState<string>("");

  const autoRunInFlightRef = useRef<Set<string>>(new Set());
  const internalClipboardValuesRef = useRef<Set<string>>(new Set());
  const clipboardEventQueueRef = useRef<Promise<void>>(Promise.resolve());

  async function writeToClipboard(
    text: string,
    markAsInternal = false,
  ): Promise<void> {
    const normalized = normalizeClipboardText(text);
    if (!normalized) return;

    if (markAsInternal) {
      internalClipboardValuesRef.current.add(normalized);
    }

    try {
      const escaped = escapeForPowerShellSingleQuotedString(normalized);
      const copyScript = `$bridgeIaClipboardText = '${escaped}'; Set-Clipboard -Value $bridgeIaClipboardText`;
      await invoke<RunPowerShellResult>(RUN_POWERSHELL_COMMAND, {
        script: copyScript,
      });
    } catch (error) {
      if (markAsInternal) {
        internalClipboardValuesRef.current.delete(normalized);
      }
      throw error;
    }
  }

  function isInternalClipboardEcho(text: string): boolean {
    const normalized = normalizeClipboardText(text);
    if (!normalized) return false;
    if (!internalClipboardValuesRef.current.has(normalized)) return false;

    internalClipboardValuesRef.current.delete(normalized);
    return true;
  }

  async function executeCommandForItem(
    itemId: string,
    commandText: string,
  ): Promise<void> {
    const normalized = normalizeCommand(commandText).trim();
    if (!normalized || autoRunInFlightRef.current.has(itemId)) return;

    autoRunInFlightRef.current.add(itemId);

    setHistory((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              executionStatus: "running",
              executionResult: "",
            }
          : item,
      ),
    );

    try {
      const result = await invoke<RunPowerShellResult>(RUN_POWERSHELL_COMMAND, {
        script: normalized,
      });

      const formatted = formatRunResult(result);
      const clipboardOutput = getClipboardOutputText(result);

      setHistory((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                executionStatus: "success",
                executionResult: formatted,
              }
            : item,
        ),
      );

      setLastOutput(formatted);

      if (clipboardOutput) {
        await writeToClipboard(clipboardOutput, true);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      setHistory((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                executionStatus: "error",
                executionResult: message,
              }
            : item,
        ),
      );
    } finally {
      autoRunInFlightRef.current.delete(itemId);
    }
  }

  async function handleUse(text: string): Promise<void> {
    const normalized = normalizeCommand(text);
    setSelectedCommand(normalized);
    await writeToClipboard(normalized, true);
  }

  async function handleExecuteManual(): Promise<void> {
    const normalized = normalizeCommand(selectedCommand).trim();
    if (!normalized) return;

    setIsExecutingManual(true);

    try {
      const result = await invoke<RunPowerShellResult>(RUN_POWERSHELL_COMMAND, {
        script: normalized,
      });

      const formatted = formatRunResult(result);
      const clipboardOutput = getClipboardOutputText(result);

      setLastOutput(formatted);

      if (clipboardOutput) {
        await writeToClipboard(clipboardOutput, true);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLastOutput(message);
    } finally {
      setIsExecutingManual(false);
    }
  }

  useEffect(() => {
    let unlisten: UnlistenFn | undefined;

    const processClipboardEvent = async (
      payload: ClipboardPayload | undefined,
    ): Promise<void> => {
      const rawText = payload?.text ?? "";
      const trimmed = normalizeClipboardText(rawText);

      if (!trimmed || isInternalClipboardEcho(trimmed)) {
        return;
      }

      const candidate = isPowerShellCandidate(trimmed);

      const newItem: HistoryItem = {
        id: makeId(),
        text: trimmed,
        createdAt: new Date().toISOString(),
        isCandidate: candidate,
        autoExecuted: false,
        executionStatus: "idle",
        executionResult: "",
      };

      setHistory((prev) => [newItem, ...prev]);

      if (candidate) {
        setSelectedCommand(normalizeCommand(trimmed));
      }

      if (candidate && autoRun) {
        const autoRunItem: HistoryItem = {
          ...newItem,
          autoExecuted: true,
        };

        setHistory((prev) => [
          autoRunItem,
          ...prev.filter((item) => item.id !== newItem.id),
        ]);

        await executeCommandForItem(autoRunItem.id, autoRunItem.text);
      }
    };

    const setup = async (): Promise<void> => {
      unlisten = await listen<ClipboardPayload>(
        CLIPBOARD_EVENT_NAME,
        (event) => {
          clipboardEventQueueRef.current = clipboardEventQueueRef.current
            .catch(() => {
              return;
            })
            .then(() => processClipboardEvent(event.payload));
        },
      );
    };

    void setup();

    return () => {
      if (unlisten) void unlisten();
    };
  }, [autoRun]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <h1>Bridge IA</h1>
          <p className="subtitle">Clipboard watcher + PowerShell runner</p>
        </div>

        <label className="auto-run-toggle">
          <input
            type="checkbox"
            checked={autoRun}
            onChange={(e) => setAutoRun(e.target.checked)}
          />
          <span>Auto run detected clipboard command</span>
        </label>
      </header>

      <section className="panel current-command-panel">
        <div className="panel-header">
          <h2>Current command</h2>

          <div className="panel-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => void handleUse(selectedCommand)}
              disabled={!selectedCommand.trim()}
            >
              Use
            </button>

            <button
              type="button"
              className="primary-button"
              onClick={() => void handleExecuteManual()}
              disabled={!selectedCommand.trim() || isExecutingManual}
            >
              {isExecutingManual ? "Executing..." : "Execute"}
            </button>
          </div>
        </div>

        <textarea
          className="command-textarea"
          value={selectedCommand}
          onChange={(e) => setSelectedCommand(e.target.value)}
          placeholder="Detected PowerShell command will appear here..."
        />
      </section>

      <section className="panel output-panel">
        <div className="panel-header">
          <h2>Last output</h2>

          <button
            type="button"
            className="secondary-button"
            onClick={() => void writeToClipboard(lastOutput, true)}
            disabled={!lastOutput.trim()}
          >
            Copy output
          </button>
        </div>

        <pre className="output-box">{lastOutput || "No output yet."}</pre>
      </section>

      <section className="panel history-panel">
        <div className="panel-header">
          <h2>History</h2>
          <span className="history-count">{history.length} items</span>
        </div>

        <div className="history-list">
          {history.length === 0 ? (
            <div className="empty-state">No clipboard items detected yet.</div>
          ) : (
            history.map((item) => (
              <article key={item.id} className="history-item">
                <div className="history-meta">
                  <span>{new Date(item.createdAt).toLocaleString()}</span>

                  <div className="history-badges">
                    {item.isCandidate && (
                      <span className="badge badge-candidate">PowerShell</span>
                    )}

                    {item.autoExecuted && (
                      <span className="badge badge-auto">Auto-run</span>
                    )}

                    {item.executionStatus === "running" && (
                      <span className="badge badge-running">Running</span>
                    )}

                    {item.executionStatus === "success" && (
                      <span className="badge badge-success">Success</span>
                    )}

                    {item.executionStatus === "error" && (
                      <span className="badge badge-error">Error</span>
                    )}
                  </div>
                </div>

                <pre className="history-text">{item.text}</pre>

                <div className="history-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void handleUse(item.text)}
                  >
                    Use
                  </button>

                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void executeCommandForItem(item.id, item.text)}
                    disabled={
                      !item.isCandidate || item.executionStatus === "running"
                    }
                  >
                    {item.executionStatus === "running"
                      ? "Executing..."
                      : "Execute"}
                  </button>
                </div>

                {!!item.executionResult && (
                  <pre className="history-result">{item.executionResult}</pre>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </main>
  );
}