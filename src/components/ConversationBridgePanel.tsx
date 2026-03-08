// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\ConversationBridgePanel.tsx

import type { ConversationMessage } from "../types/conversation";
import { normalizeClipboardText } from "../utils/clipboard";

type ConversationBridgePanelProps = {
  conversationBridgeEnabled: boolean;
  conversationInput: string;
  onChangeConversationInput: (value: string) => void;
  onSend: () => void;
  onCopyReply: () => void;
  conversationMessages: ConversationMessage[];
  conversationError: string;
  conversationElapsedMs: number | null;
  isSendingConversation: boolean;
  latestBridgeReply: string;
};

export default function ConversationBridgePanel({
  conversationBridgeEnabled,
  conversationInput,
  onChangeConversationInput,
  onSend,
  onCopyReply,
  conversationMessages,
  conversationError,
  conversationElapsedMs,
  isSendingConversation,
  latestBridgeReply,
}: ConversationBridgePanelProps) {
  return (
    <section
      aria-label="GPT conversation bridge manual panel"
      style={{
        display: "grid",
        gap: "0.75rem",
        padding: "1rem",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: "12px",
        marginBottom: "1rem",
      }}
    >
      <div>
        <strong>GPT conversation bridge</strong>
      </div>

      <textarea
        aria-label="GPT conversation bridge input"
        value={conversationInput}
        onChange={(event) => onChangeConversationInput(event.target.value)}
        placeholder="Escribe aquí el mensaje para el bridge..."
        rows={4}
        style={{
          width: "100%",
          resize: "vertical",
          padding: "0.75rem",
          borderRadius: "8px",
          background: "#0b0f14",
          color: "#e6edf3",
          border: "1px solid rgba(255,255,255,0.15)",
          outline: "none",
          fontFamily: "inherit",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.04)",
        }}
      />

      <div
        style={{
          display: "flex",
          gap: "0.75rem",
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={onSend}
          disabled={
            !conversationBridgeEnabled ||
            !normalizeClipboardText(conversationInput) ||
            isSendingConversation
          }
        >
          {isSendingConversation ? "Sending..." : "Send to GPT bridge"}
        </button>

        <button
          type="button"
          onClick={onCopyReply}
          disabled={!normalizeClipboardText(latestBridgeReply)}
        >
          Copy GPT reply
        </button>

        <span>
          Bridge: {conversationBridgeEnabled ? "enabled" : "disabled"}
        </span>

        {conversationElapsedMs !== null ? (
          <span>Elapsed: {conversationElapsedMs} ms</span>
        ) : null}
      </div>

      {conversationError ? (
        <div
          role="alert"
          style={{
            whiteSpace: "pre-wrap",
            border: "1px solid rgba(255, 120, 120, 0.35)",
            borderRadius: "8px",
            padding: "0.75rem",
          }}
        >
          {conversationError}
        </div>
      ) : null}

      <div
        aria-label="GPT conversation bridge history"
        style={{
          display: "grid",
          gap: "0.75rem",
        }}
      >
        {conversationMessages.length === 0 ? (
          <div
            style={{
              minHeight: "72px",
              whiteSpace: "pre-wrap",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: "8px",
              padding: "0.75rem",
            }}
          >
            No GPT messages yet.
          </div>
        ) : (
          conversationMessages.map((message) => (
            <div
              key={message.id}
              style={{
                border: "1px solid rgba(255, 255, 255, 0.12)",
                borderRadius: "8px",
                padding: "0.75rem",
                whiteSpace: "pre-wrap",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  marginBottom: "0.5rem",
                  fontSize: "0.9rem",
                  opacity: 0.85,
                }}
              >
                <strong>{message.role === "user" ? "USER" : "BRIDGE"}</strong>
                <span>
                  {new Date(message.createdAt).toLocaleString()}
                  {message.elapsedMs !== undefined
                    ? ` · ${message.elapsedMs} ms`
                    : ""}
                </span>
              </div>
              <div>{message.text}</div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
