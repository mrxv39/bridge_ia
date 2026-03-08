// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\utils\conversation.ts

import type {
  ConversationBridgeResponse,
  ConversationMessage,
} from "../types/conversation";

export function extractConversationReply(
  result: ConversationBridgeResponse | string,
): string {
  if (typeof result === "string") {
    return result.trim();
  }

  const candidates = [
    result.reply,
    result.response,
    result.text,
    result.output,
    result.error,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return "";
}

export function getLatestBridgeReply(
  messages: ConversationMessage[],
): string {
  return (
    [...messages]
      .reverse()
      .find(
        (message) => message.role === "bridge" && message.text.trim().length > 0,
      )?.text ?? ""
  );
}
