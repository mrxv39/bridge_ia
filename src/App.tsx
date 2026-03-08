// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\App.tsx

import { useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";

import TopBar from "./components/TopBar";
import CurrentCommandPanel from "./components/CurrentCommandPanel";
import OutputPanel from "./components/OutputPanel";
import HistoryPanel from "./components/HistoryPanel";
import ConversationBridgePanel from "./components/ConversationBridgePanel";

import type {
  ClipboardPayload,
  HistoryItem,
  RunPowerShellResult,
} from "./types/bridge";

import {
  escapeForPowerShellSingleQuotedString,
  makeId,
  normalizeClipboardText,
} from "./utils/clipboard";

import {
  formatRunResult,
  getClipboardOutputText,
  isPowerShellCandidate,
  normalizeCommand,
} from "./utils/powershell";

import { useConversationBridge } from "./hooks/useConversationBridge";

const CLIPBOARD_EVENT_NAME = "clipboard_update";
const RUN_POWERSHELL_COMMAND = "run_powershell";
const GET_CONVERSATION_BRIDGE_ENABLED_COMMAND =
  "get_conversation_bridge_enabled";
const SET_CONVERSATION_BRIDGE_ENABLED_COMMAND =
  "set_conversation_bridge_enabled";

export default function App() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selectedCommand, setSelectedCommand] = useState<string>("");
  const [autoRun, setAutoRun] = useState<boolean>(false);
  const [conversationBridgeEnabled, setConversationBridgeEnabled] =
    useState<boolean>(false);
  const [isExecutingManual, setIsExecutingManual] = useState<boolean>(false);
  const [lastOutput, setLastOutput] = useState<string>("");

  const autoRunInFlightRef = useRef<Set<string>>(new Set());
  const internalClipboardValuesRef = useRef<Set<string>>(new Set());
  const clipboardEventQueueRef = useRef<Promise<void>>(Promise.resolve());

  async function syncConversationBridgeEnabled(enabled: boolean): Promise<void> {
    await invoke(SET_CONVERSATION_BRIDGE_ENABLED_COMMAND, { enabled });
    setConversationBridgeEnabled(enabled);
  }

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

  const {
    conversationInput,
    setConversationInput,
    conversationMessages,
    conversationError,
    conversationElapsedMs,
    isSendingConversation,
    latestBridgeReply,
    handleSendConversationManual,
  } = useConversationBridge({
    conversationBridgeEnabled,
    writeToClipboard,
  });

  useEffect(() => {
    let isMounted = true;

    const loadConversationBridgeState = async (): Promise<void> => {
      try {
        const enabled = await invoke<boolean>(
          GET_CONVERSATION_BRIDGE_ENABLED_COMMAND,
        );

        if (isMounted) {
          setConversationBridgeEnabled(enabled);
        }
      } catch (error) {
        console.error("Failed to load conversation bridge state:", error);
      }
    };

    void loadConversationBridgeState();

    return () => {
      isMounted = false;
    };
  }, []);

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
      <TopBar
        autoRun={autoRun}
        onToggleAutoRun={setAutoRun}
        conversationBridgeEnabled={conversationBridgeEnabled}
        onToggleConversationBridge={(value) => {
          void syncConversationBridgeEnabled(value);
        }}
      />

      <ConversationBridgePanel
        conversationBridgeEnabled={conversationBridgeEnabled}
        conversationInput={conversationInput}
        onChangeConversationInput={setConversationInput}
        onSend={() => {
          void handleSendConversationManual();
        }}
        onCopyReply={() => {
          void writeToClipboard(latestBridgeReply, true);
        }}
        conversationMessages={conversationMessages}
        conversationError={conversationError}
        conversationElapsedMs={conversationElapsedMs}
        isSendingConversation={isSendingConversation}
        latestBridgeReply={latestBridgeReply}
      />

      <CurrentCommandPanel
        selectedCommand={selectedCommand}
        isExecutingManual={isExecutingManual}
        onChangeSelectedCommand={setSelectedCommand}
        onUse={() => {
          void handleUse(selectedCommand);
        }}
        onExecute={() => {
          void handleExecuteManual();
        }}
      />

      <OutputPanel
        lastOutput={lastOutput}
        onCopyOutput={() => {
          void writeToClipboard(lastOutput, true);
        }}
      />

      <HistoryPanel
        history={history}
        onUse={handleUse}
        onExecute={executeCommandForItem}
      />
    </main>
  );
}
