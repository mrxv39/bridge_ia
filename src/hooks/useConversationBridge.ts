// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\hooks\useConversationBridge.ts

import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import type {
  ConversationBridgeResponse,
  ConversationMessage,
} from "../types/conversation";

import { makeId, normalizeClipboardText } from "../utils/clipboard";
import {
  extractConversationReply,
  getLatestBridgeReply,
} from "../utils/conversation";

const SEND_CONVERSATION_BRIDGE_MESSAGE_COMMAND =
  "send_conversation_bridge_message";

type UseConversationBridgeOptions = {
  conversationBridgeEnabled: boolean;
  writeToClipboard: (text: string, markAsInternal?: boolean) => Promise<void>;
};

type UseConversationBridgeResult = {
  conversationInput: string;
  setConversationInput: React.Dispatch<React.SetStateAction<string>>;
  conversationMessages: ConversationMessage[];
  conversationError: string;
  conversationElapsedMs: number | null;
  isSendingConversation: boolean;
  latestBridgeReply: string;
  handleSendConversationManual: () => Promise<void>;
};

export function useConversationBridge({
  conversationBridgeEnabled,
  writeToClipboard,
}: UseConversationBridgeOptions): UseConversationBridgeResult {
  const [conversationInput, setConversationInput] = useState<string>("");
  const [conversationMessages, setConversationMessages] = useState<
    ConversationMessage[]
  >([]);
  const [conversationError, setConversationError] = useState<string>("");
  const [conversationElapsedMs, setConversationElapsedMs] = useState<
    number | null
  >(null);
  const [isSendingConversation, setIsSendingConversation] =
    useState<boolean>(false);

  const latestBridgeReply = useMemo(
    () => getLatestBridgeReply(conversationMessages),
    [conversationMessages],
  );

  async function handleSendConversationManual(): Promise<void> {
    const normalized = normalizeClipboardText(conversationInput);
    if (!normalized || !conversationBridgeEnabled || isSendingConversation) {
      return;
    }

    const userMessage: ConversationMessage = {
      id: makeId(),
      role: "user",
      text: normalized,
      createdAt: new Date().toISOString(),
    };

    setConversationMessages((prev) => [...prev, userMessage]);
    setIsSendingConversation(true);
    setConversationError("");
    setConversationElapsedMs(null);

    try {
      const result = await invoke<ConversationBridgeResponse | string>(
        SEND_CONVERSATION_BRIDGE_MESSAGE_COMMAND,
        {
          text: normalized,
        },
      );

      const reply = extractConversationReply(result);
      const elapsedMs =
        typeof result === "object" &&
        result !== null &&
        typeof result.elapsedMs === "number"
          ? result.elapsedMs
          : null;

      if (!reply) {
        throw new Error("El conversation bridge no devolvió respuesta.");
      }

      const bridgeMessage: ConversationMessage = {
        id: makeId(),
        role: "bridge",
        text: reply,
        createdAt: new Date().toISOString(),
        elapsedMs: elapsedMs ?? undefined,
      };

      setConversationMessages((prev) => [...prev, bridgeMessage]);
      setConversationElapsedMs(elapsedMs);
      await writeToClipboard(reply, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setConversationError(message);

      const errorMessage: ConversationMessage = {
        id: makeId(),
        role: "bridge",
        text: `ERROR: ${message}`,
        createdAt: new Date().toISOString(),
      };

      setConversationMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsSendingConversation(false);
    }
  }

  return {
    conversationInput,
    setConversationInput,
    conversationMessages,
    conversationError,
    conversationElapsedMs,
    isSendingConversation,
    latestBridgeReply,
    handleSendConversationManual,
  };
}
