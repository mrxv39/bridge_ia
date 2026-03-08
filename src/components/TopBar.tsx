// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\TopBar.tsx

type TopBarProps = {
  autoRun: boolean;
  onToggleAutoRun: (value: boolean) => void;
  conversationBridgeEnabled: boolean;
  onToggleConversationBridge: (value: boolean) => void;
};

export default function TopBar({
  autoRun,
  onToggleAutoRun,
  conversationBridgeEnabled,
  onToggleConversationBridge,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div>
        <h1>Bridge IA</h1>
        <p className="subtitle">Clipboard watcher + PowerShell runner</p>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
          alignItems: "flex-end",
        }}
      >
        <label className="auto-run-toggle">
          <input
            type="checkbox"
            checked={autoRun}
            onChange={(e) => onToggleAutoRun(e.target.checked)}
          />
          <span>Auto run detected clipboard command</span>
        </label>

        <label className="auto-run-toggle">
          <input
            type="checkbox"
            checked={conversationBridgeEnabled}
            onChange={(e) => onToggleConversationBridge(e.target.checked)}
          />
          <span>Enable GPT conversation bridge</span>
        </label>
      </div>
    </header>
  );
}
