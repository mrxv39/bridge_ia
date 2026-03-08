// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\CurrentCommandPanel.tsx

type CurrentCommandPanelProps = {
  selectedCommand: string;
  isExecutingManual: boolean;
  onChangeSelectedCommand: (value: string) => void;
  onUse: () => void | Promise<void>;
  onExecute: () => void | Promise<void>;
};

export default function CurrentCommandPanel({
  selectedCommand,
  isExecutingManual,
  onChangeSelectedCommand,
  onUse,
  onExecute,
}: CurrentCommandPanelProps) {
  return (
    <section className="panel current-command-panel">
      <div className="panel-header">
        <h2>Current command</h2>

        <div className="panel-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => void onUse()}
            disabled={!selectedCommand.trim()}
          >
            Use
          </button>

          <button
            type="button"
            className="primary-button"
            onClick={() => void onExecute()}
            disabled={!selectedCommand.trim() || isExecutingManual}
          >
            {isExecutingManual ? "Executing..." : "Execute"}
          </button>
        </div>
      </div>

      <textarea
        className="command-textarea"
        value={selectedCommand}
        onChange={(e) => onChangeSelectedCommand(e.target.value)}
        placeholder="Detected PowerShell command will appear here..."
      />
    </section>
  );
}
