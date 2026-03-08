// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\TopBar.tsx

type TopBarProps = {
  autoRun: boolean;
  onToggleAutoRun: (value: boolean) => void;
};

export default function TopBar({
  autoRun,
  onToggleAutoRun,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div>
        <h1>Bridge IA</h1>
        <p className="subtitle">Clipboard watcher + PowerShell runner</p>
      </div>

      <label className="auto-run-toggle">
        <input
          type="checkbox"
          checked={autoRun}
          onChange={(e) => onToggleAutoRun(e.target.checked)}
        />
        <span>Auto run detected clipboard command</span>
      </label>
    </header>
  );
}
