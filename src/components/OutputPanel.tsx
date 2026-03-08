// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\components\OutputPanel.tsx

type OutputPanelProps = {
  lastOutput: string;
  onCopyOutput: () => void | Promise<void>;
};

export default function OutputPanel({
  lastOutput,
  onCopyOutput,
}: OutputPanelProps) {
  return (
    <section className="panel output-panel">
      <div className="panel-header">
        <h2>Last output</h2>

        <button
          type="button"
          className="secondary-button"
          onClick={() => void onCopyOutput()}
          disabled={!lastOutput.trim()}
        >
          Copy output
        </button>
      </div>

      <pre className="output-box">{lastOutput || "No output yet."}</pre>
    </section>
  );
}
