// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\App.tsx

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";

import TopBar from "./components/TopBar";
import CurrentCommandPanel from "./components/CurrentCommandPanel";
import OutputPanel from "./components/OutputPanel";
import HistoryPanel from "./components/HistoryPanel";
import ConversationBridgePanel from "./components/ConversationBridgePanel";

import { useConversationBridge } from "./hooks/useConversationBridge";
import { usePowerShellBridge } from "./hooks/usePowerShellBridge";

const GET_CONVERSATION_BRIDGE_ENABLED_COMMAND =
  "get_conversation_bridge_enabled";
const SET_CONVERSATION_BRIDGE_ENABLED_COMMAND =
  "set_conversation_bridge_enabled";

export default function App() {
  const [conversationBridgeEnabled, setConversationBridgeEnabled] =
    useState<boolean>(false);

  const {
    history,
    selectedCommand,
    setSelectedCommand,
    autoRun,
    setAutoRun,
    isExecutingManual,
    lastOutput,
    writeToClipboard,
    handleUse,
    handleExecuteManual,
    executeCommandForItem,
  } = usePowerShellBridge();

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

  async function syncConversationBridgeEnabled(enabled: boolean): Promise<void> {
    await invoke(SET_CONVERSATION_BRIDGE_ENABLED_COMMAND, { enabled });
    setConversationBridgeEnabled(enabled);
  }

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
