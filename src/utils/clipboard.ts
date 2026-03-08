// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\utils\clipboard.ts

export function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeClipboardText(text: string): string {
  return (text ?? "").replace(/\r\n/g, "\n").trim();
}

export function escapeForPowerShellSingleQuotedString(text: string): string {
  return text.replace(/'/g, "''");
}
