// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src\utils\powershell.ts

import type { RunPowerShellResult } from "../types/bridge";
import { normalizeClipboardText } from "./clipboard";

export function isLikelyPowerShellErrorOutput(text: string): boolean {
  const value = normalizeClipboardText(text);

  if (!value) return false;

  const hasDiagnosticMarkers =
    /CategoryInfo\s*:/i.test(value) ||
    /FullyQualifiedErrorId\s*:/i.test(value) ||
    /ParentContainsErrorRecordException/i.test(value) ||
    /ParserError/i.test(value);

  const hasPowerShellLocation =
    /^En\s+.+CarÃ¡cter\s*:/im.test(value) ||
    /^En\s+.+CarÃƒÂ¡cter\s*:/im.test(value) ||
    /^At\s+.+char\s*:/im.test(value);

  const hasErrorExcerpt = /^\+\s/m.test(value);

  const startsLikeCmdletError =
    /^[A-Za-z][A-Za-z0-9-]*\s*:\s/m.test(value) && hasDiagnosticMarkers;

  return (
    startsLikeCmdletError ||
    (hasPowerShellLocation && hasErrorExcerpt) ||
    (hasDiagnosticMarkers && hasErrorExcerpt)
  );
}

export function isPowerShellCandidate(text: string): boolean {
  const value = normalizeClipboardText(text);
  if (!value) return false;
  if (isLikelyPowerShellErrorOutput(value)) return false;

  const patterns: RegExp[] = [
    /^PS\s*>/i,
    /^powershell(?:\.exe)?\b/i,
    /^pwsh(?:\.exe)?\b/i,
    /^Get-/i,
    /^Set-/i,
    /^New-/i,
    /^Remove-/i,
    /^Start-/i,
    /^Stop-/i,
    /^Copy-/i,
    /^Move-/i,
    /^Test-/i,
    /^Select-/i,
    /^Where-Object\b/i,
    /^ForEach-Object\b/i,
    /^Invoke-/i,
    /^Write-/i,
    /^Clear-/i,
    /^cd\b/i,
    /^ls\b/i,
    /^dir\b/i,
    /^cat\b/i,
    /^type\b/i,
    /^ni\b/i,
    /^gi\b/i,
    /^gc\b/i,
    /^sc\b/i,
    /^mkdir\b/i,
    /^echo\b/i,
    /^\$[a-z_][a-z0-9_]*/i,
    /^\.\//i,
    /^\.\\/i,
  ];

  return patterns.some((pattern) => pattern.test(value));
}

export function normalizeCommand(text: string): string {
  let normalized = text.trim();
  normalized = normalized.replace(/^PS\s*> ?/gim, "").trim();

  if (normalized.startsWith("```powershell") && normalized.endsWith("```")) {
    normalized = normalized
      .replace(/^```powershell/i, "")
      .replace(/```$/, "")
      .trim();
  }

  if (normalized.startsWith("```") && normalized.endsWith("```")) {
    normalized = normalized.replace(/^```/i, "").replace(/```$/, "").trim();
  }

  return normalized;
}

export function formatRunResult(result: RunPowerShellResult): string {
  const [stdout, stderr, exitCode, durationMs] = result;
  const parts: string[] = [];

  if (stdout?.trim()) parts.push(stdout.trim());
  if (stderr?.trim()) parts.push(stderr.trim());

  parts.push(`Exit code: ${exitCode}`);
  parts.push(`Duration ms: ${durationMs}`);

  return parts.join("\n\n").trim();
}

export function getClipboardOutputText(result: RunPowerShellResult): string {
  const [stdout, stderr] = result;

  if (stdout?.trim()) return stdout.trim();
  if (stderr?.trim()) return stderr.trim();

  return "";
}
