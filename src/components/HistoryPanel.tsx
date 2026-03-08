// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\HistoryPanel.tsx

import type { HistoryItem } from "../types/bridge";
import HistoryItemCard from "./HistoryItemCard";

type HistoryPanelProps = {
  history: HistoryItem[];
  onUse: (text: string) => void | Promise<void>;
  onExecute: (itemId: string, text: string) => void | Promise<void>;
};

export default function HistoryPanel({
  history,
  onUse,
  onExecute,
}: HistoryPanelProps) {
  return (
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
            <HistoryItemCard
              key={item.id}
              item={item}
              onUse={onUse}
              onExecute={onExecute}
            />
          ))
        )}
      </div>
    </section>
  );
}
