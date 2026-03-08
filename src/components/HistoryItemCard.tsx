// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\HistoryItemCard.tsx

import type { HistoryItem } from "../types/bridge";

type HistoryItemCardProps = {
  item: HistoryItem;
  onUse: (text: string) => void | Promise<void>;
  onExecute: (itemId: string, text: string) => void | Promise<void>;
};

export default function HistoryItemCard({
  item,
  onUse,
  onExecute,
}: HistoryItemCardProps) {
  return (
    <article className="history-item">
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
          onClick={() => void onUse(item.text)}
        >
          Use
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={() => void onExecute(item.id, item.text)}
          disabled={!item.isCandidate || item.executionStatus === "running"}
        >
          {item.executionStatus === "running" ? "Executing..." : "Execute"}
        </button>
      </div>

      {!!item.executionResult && (
        <pre className="history-result">{item.executionResult}</pre>
      )}
    </article>
  );
}
