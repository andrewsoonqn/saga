import type { SagaTourController } from "@/lib/saga/tour";

export type ScreenState = {
  screenId: string;
  title: string;
  targets: string[];
  autoDraftOn: boolean;
  summary: string;
};

export type ActionResult = {
  ok: boolean;
  screenId: string;
  detail: string;
};

export interface SagaUiBridge {
  get_screen_state(): ScreenState;
  navigate(screenId: string): ActionResult | Promise<ActionResult>;
  highlight(targetId: string, label?: string): ActionResult | Promise<ActionResult>;
  click(targetId: string): ActionResult | Promise<ActionResult>;
}

export const SAGA_TOOL_DEFINITIONS = [
  {
    type: "function",
    name: "get_screen_state",
    description:
      "Inspect the live product UI before acting. Returns the current screen id, visible target ids, and a concise observed summary.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "navigate",
    description:
      "Navigate the real product UI to a named screen. Wait for the observed result before saying the navigation happened.",
    parameters: {
      type: "object",
      properties: {
        screenId: {
          type: "string",
          description: "Target screen id exposed by get_screen_state, such as rules or preview.",
        },
      },
      required: ["screenId"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "highlight",
    description:
      "Draw attention to a real UI target with a visible spotlight or arrow. Wait for the observed result before claiming it is highlighted.",
    parameters: {
      type: "object",
      properties: {
        targetId: {
          type: "string",
          description: "Target id exposed by get_screen_state.",
        },
        label: {
          type: "string",
          description: "Short optional label shown beside the highlight.",
        },
      },
      required: ["targetId"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "click",
    description:
      "Click a real product UI target. If the target requires human approval, respect the approval result and never claim success unless the UI observed the change.",
    parameters: {
      type: "object",
      properties: {
        targetId: {
          type: "string",
          description: "Target id exposed by get_screen_state.",
        },
      },
      required: ["targetId"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "start_detour",
    description:
      "ONLY call this if the visitor explicitly spoke or typed a real question that interrupts the guided walkthrough. NEVER call this on silence, background noise, or at the start of the session.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Concise visitor question or reason for leaving the walkthrough temporarily.",
        },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "resume_tour",
    description:
      "Resume the preserved guided walkthrough after a detour. Use the returned summary to continue from the exact current step.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
] as const;

export type SagaToolName =
  | "get_screen_state"
  | "navigate"
  | "highlight"
  | "click"
  | "start_detour"
  | "resume_tour";

export type SagaToolCall = {
  name: SagaToolName | string;
  arguments?: Record<string, unknown> | string | null;
  callId?: string;
};

export type SagaToolResult = ScreenState | ActionResult;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseToolArguments(input: SagaToolCall["arguments"]): Record<string, unknown> {
  if (!input) {
    return {};
  }

  if (typeof input === "string") {
    if (!input.trim()) {
      return {};
    }
    const parsed: unknown = JSON.parse(input);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Tool arguments must decode to a JSON object.");
    }
    return parsed as Record<string, unknown>;
  }

  return input;
}

function stringArgument(args: Record<string, unknown>, key: string, required: boolean): string | undefined {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) {
    if (required) {
      throw new Error(`Missing required string argument: ${key}.`);
    }
    return undefined;
  }
  return value;
}

async function safeScreenId(bridge: SagaUiBridge): Promise<string> {
  try {
    const state = await bridge.get_screen_state();
    return typeof state.screenId === "string" && state.screenId ? state.screenId : "unknown";
  } catch {
    return "unknown";
  }
}

function isActionResult(value: unknown): value is ActionResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<ActionResult>;
  return (
    typeof candidate.ok === "boolean" &&
    typeof candidate.screenId === "string" &&
    typeof candidate.detail === "string"
  );
}

async function observedAction(
  bridge: SagaUiBridge,
  action: () => ActionResult | Promise<ActionResult>
): Promise<ActionResult> {
  const fallbackScreenId = await safeScreenId(bridge);

  try {
    const result = await action();
    if (!isActionResult(result)) {
      return {
        ok: false,
        screenId: fallbackScreenId,
        detail: "UI bridge returned a malformed action result; Saga cannot claim the action succeeded.",
      };
    }
    return result;
  } catch (error) {
    return {
      ok: false,
      screenId: fallbackScreenId,
      detail: errorMessage(error),
    };
  }
}

async function stateOrError(bridge: SagaUiBridge): Promise<SagaToolResult> {
  try {
    return await bridge.get_screen_state();
  } catch (error) {
    return {
      ok: false,
      screenId: "unknown",
      detail: errorMessage(error),
    };
  }
}

async function tourAction(
  bridge: SagaUiBridge,
  tourController: SagaTourController | null | undefined,
  action: "start_detour" | "resume_tour",
  args: Record<string, unknown>
): Promise<ActionResult> {
  const screenId = await safeScreenId(bridge);

  if (!tourController) {
    return {
      ok: false,
      screenId,
      detail: "No tour controller is attached, so Saga cannot preserve or resume the walkthrough state.",
    };
  }

  const wasDetour = tourController.getState().interrupted;
  const result = action === "start_detour"
    ? tourController.startDetour(stringArgument(args, "reason", true) as string)
    : tourController.resume();

  return {
    ok: action === "resume_tour" ? wasDetour : true,
    screenId,
    detail: result.summary,
  };
}

export async function dispatchSagaTool(
  bridge: SagaUiBridge,
  tourController: SagaTourController | null | undefined,
  call: SagaToolCall
): Promise<SagaToolResult> {
  let args: Record<string, unknown>;

  try {
    args = parseToolArguments(call.arguments);
  } catch (error) {
    return {
      ok: false,
      screenId: await safeScreenId(bridge),
      detail: errorMessage(error),
    };
  }

  try {
    const tour = tourController?.getState();
    const step = tour?.interrupted ? null : tour?.activeStepId;
    switch (call.name) {
      case "get_screen_state":
        return await stateOrError(bridge);
      case "navigate": {
        const screenId = stringArgument(args, "screenId", true);
        if (step && screenId === "preview" && !bridge.get_screen_state().autoDraftOn) {
          return { ok: false, screenId: bridge.get_screen_state().screenId, detail: "Auto-draft is still off. Click auto-draft-switch on Rules before continuing the walkthrough." };
        }
        return await observedAction(bridge, () => bridge.navigate(screenId as string));
      }
      case "highlight": {
        const targetId = stringArgument(args, "targetId", true);
        const label = stringArgument(args, "label", false);
        const result = await observedAction(bridge, () => bridge.highlight(targetId as string, label));
        if (result.ok && step === tourController?.getState().activeStepId &&
            ((step === "draft-mode" && targetId === "publish-live-btn") ||
             (step === "external-guardrail" && targetId === "preview-external-row" && bridge.get_screen_state().autoDraftOn))) {
          tourController?.advance();
        }
        return result;
      }
      case "click": {
        const targetId = stringArgument(args, "targetId", true);
        if ((step === "auto-draft" || step === "external-guardrail") && targetId === "auto-draft-switch") {
          const screen = bridge.get_screen_state();
          const result = screen.screenId === "rules" && screen.autoDraftOn
            ? { ok: true, screenId: screen.screenId, detail: "Observed: Auto-draft replies is already on." }
            : await observedAction(bridge, () => bridge.click(targetId));
          if (!result.ok) return result;
          if (!bridge.get_screen_state().autoDraftOn) return { ...result, ok: false, detail: "Auto-draft replies is still off." };
          if (tourController?.getState().activeStepId === "auto-draft") tourController.advance();
          return result;
        }
        return await observedAction(bridge, () => bridge.click(targetId as string));
      }
      case "start_detour":
      case "resume_tour":
        return await tourAction(bridge, tourController, call.name, args);
      default:
        return {
          ok: false,
          screenId: await safeScreenId(bridge),
          detail: `Unknown Saga tool: ${call.name}.`,
        };
    }
  } catch (error) {
    return {
      ok: false,
      screenId: await safeScreenId(bridge),
      detail: errorMessage(error),
    };
  }
}
