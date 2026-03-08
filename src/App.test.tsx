// src/App.test.tsx
// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

type ClipboardPayload = {
  text: string;
  length?: number;
};

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

let clipboardCallback: ((event: { payload: ClipboardPayload }) => void | Promise<void>) | null = null;

const listenMock = vi.fn();
const invokeMock = vi.fn();

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

async function emitClipboard(text: string): Promise<void> {
  await waitFor(() => {
    expect(clipboardCallback).not.toBeNull();
  });

  await act(async () => {
    await clipboardCallback?.({
      payload: {
        text,
        length: text.length,
      },
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  clipboardCallback = null;

  listenMock.mockImplementation(async (_eventName: string, cb: typeof clipboardCallback) => {
    clipboardCallback = cb;
    return () => {};
  });

  invokeMock.mockImplementation(async (_commandName: string, payload: { script: string }) => {
    if (payload.script.includes("Set-Clipboard")) {
      return ["", "", 0, 1];
    }

    if (payload.script.includes("Get-Item C:\\archivo_que_no_existe_123.txt")) {
      return [
        "",
        "Get-Item : Cannot find path 'C:\\archivo_que_no_existe_123.txt' because it does not exist.",
        1,
        5,
      ];
    }

    if (payload.script.includes("Write-Output")) {
      return ["OUTPUT_OK", "", 0, 10];
    }

    if (payload.script.includes("Get-Date")) {
      return ["Sunday, March 8, 2026", "", 0, 12];
    }

    return ["OUTPUT_OK", "", 0, 10];
  });

  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  cleanup();
});

describe("Bridge IA Clipboard + PowerShell runner", () => {
  it("renders the initial idle state", () => {
    render(<App />);

    expect(screen.getByText("Bridge IA")).toBeTruthy();
    expect(screen.getByText("Clipboard watcher + PowerShell runner")).toBeTruthy();
    expect(screen.getByText("Current command")).toBeTruthy();
    expect(screen.getByText("Last output")).toBeTruthy();
    expect(screen.getByText("History")).toBeTruthy();
    expect(screen.getByText("No output yet.")).toBeTruthy();
    expect(screen.getByText("No clipboard items detected yet.")).toBeTruthy();
    expect(screen.getByText(/0\s+items/i)).toBeTruthy();

    const executeButtons = screen.getAllByRole("button", { name: "Execute" });
    expect((executeButtons[0] as HTMLButtonElement).disabled).toBe(true);

    const copyOutputButton = screen.getByRole("button", { name: "Copy output" });
    expect((copyOutputButton as HTMLButtonElement).disabled).toBe(true);

    const autoRunCheckbox = screen.getByLabelText(/auto run detected clipboard command/i) as HTMLInputElement;
    expect(autoRunCheckbox.checked).toBe(false);
  });

  it("toggles auto-run on and off from the checkbox", async () => {
    const user = userEvent.setup();
    render(<App />);

    const autoRunCheckbox = screen.getByLabelText(/auto run detected clipboard command/i) as HTMLInputElement;

    expect(autoRunCheckbox.checked).toBe(false);

    await user.click(autoRunCheckbox);
    expect(autoRunCheckbox.checked).toBe(true);

    await user.click(autoRunCheckbox);
    expect(autoRunCheckbox.checked).toBe(false);
  });

  it("detects a PowerShell command and adds to history", async () => {
    render(<App />);

    await emitClipboard("Get-Date");

    expect(screen.getByDisplayValue("Get-Date")).toBeTruthy();
    expect(screen.getByText(/1\s+items/i)).toBeTruthy();
    expect(screen.getAllByText("Get-Date").length).toBeGreaterThan(0);
    expect(screen.getByText("PowerShell")).toBeTruthy();
  });

  it("executes the current command manually from the Execute button", async () => {
    const user = userEvent.setup();
    render(<App />);

    await emitClipboard("Get-Date");

    const executeButton = screen.getAllByRole("button", { name: "Execute" })[0];
    await user.click(executeButton);

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(
        "run_powershell",
        expect.objectContaining({
          script: "Get-Date",
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Sunday, March 8, 2026/i)).toBeTruthy();
    });

    const copyOutputButton = screen.getByRole("button", { name: "Copy output" });
    expect((copyOutputButton as HTMLButtonElement).disabled).toBe(false);
  });

  it("auto-runs command and copies only stdout", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByLabelText(/auto run detected clipboard command/i));
    await emitClipboard('Write-Output "AUTO_RUN_OK"');

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(
        "run_powershell",
        expect.objectContaining({
          script: 'Write-Output "AUTO_RUN_OK"',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getAllByText(/OUTPUT_OK/i).length).toBeGreaterThan(0);
    });

    const setClipboardCalls = invokeMock.mock.calls.filter((call) => {
      const payload = call[1] as { script?: string } | undefined;
      return typeof payload?.script === "string" && payload.script.includes("Set-Clipboard");
    });

    expect(setClipboardCalls.length).toBeGreaterThanOrEqual(1);
    expect(
      setClipboardCalls.some((call) => {
        const payload = call[1] as { script?: string } | undefined;
        return payload?.script?.includes("OUTPUT_OK");
      }),
    ).toBe(true);
  });

  it("loads a history item back into the current command when Use is clicked", async () => {
    const user = userEvent.setup();
    render(<App />);

    await emitClipboard("Get-Date");

    const useButtons = screen.getAllByRole("button", { name: "Use" });
    await user.click(useButtons[1]);

    expect(screen.getByDisplayValue("Get-Date")).toBeTruthy();

    await waitFor(() => {
      const setClipboardCalls = invokeMock.mock.calls.filter((call) => {
        const payload = call[1] as { script?: string } | undefined;
        return typeof payload?.script === "string" && payload.script.includes("Set-Clipboard");
      });

      expect(setClipboardCalls.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("copies the last output when Copy output is clicked", async () => {
    const user = userEvent.setup();
    render(<App />);

    await emitClipboard("Get-Date");

    const executeButton = screen.getAllByRole("button", { name: "Execute" })[0];
    await user.click(executeButton);

    await waitFor(() => {
      expect(screen.getByText(/Sunday, March 8, 2026/i)).toBeTruthy();
    });

    const copyOutputButton = screen.getByRole("button", { name: "Copy output" });
    await user.click(copyOutputButton);

    await waitFor(() => {
      const setClipboardCalls = invokeMock.mock.calls.filter((call) => {
        const payload = call[1] as { script?: string } | undefined;
        return typeof payload?.script === "string" && payload.script.includes("Set-Clipboard");
      });

      expect(setClipboardCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("does not re-execute on internal clipboard echo", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByLabelText(/auto run detected clipboard command/i));
    await emitClipboard('Write-Output "AUTO_RUN_OK"');
    await emitClipboard("OUTPUT_OK");

    expect(screen.getByText(/1\s+items/i)).toBeTruthy();
  });

  it("handles PowerShell error output correctly", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByLabelText(/auto run detected clipboard command/i));
    await emitClipboard("Get-Item C:\\archivo_que_no_existe_123.txt");

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(
        "run_powershell",
        expect.objectContaining({
          script: "Get-Item C:\\archivo_que_no_existe_123.txt",
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getAllByText(/archivo_que_no_existe_123\.txt/i).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText(/exit code:\s*1/i).length).toBeGreaterThan(0);
  });
});

