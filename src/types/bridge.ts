// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\types\bridge.ts

export type ClipboardPayload = {
  text: string;
  length?: number;
};

export type HistoryItem = {
  id: string;
  text: string;
  createdAt: string;
  isCandidate: boolean;
  autoExecuted?: boolean;
  executionStatus?: "idle" | "running" | "success" | "error";
  executionResult?: string;
};

export type RunPowerShellResult = [string, string, number, number];
