export type TourStepStatus = "pending" | "active" | "completed" | "skipped";

export type TourStep = {
  id: string;
  screenId: string;
  title: string;
  targetIds: string[];
  status: TourStepStatus;
};

export type TourStepInput = Omit<TourStep, "status" | "targetIds"> & {
  targetIds: readonly string[];
  status?: TourStepStatus;
};

export type TourDetour = {
  id: string;
  reason: string;
  startedAtStepId: string | null;
};

export type TourState = {
  steps: TourStep[];
  activeStepId: string | null;
  interrupted: boolean;
  completed: boolean;
  detour?: TourDetour | null;
};

export type TourTransition = {
  state: TourState;
  summary: string;
};

export type SagaTourController = {
  getState(): TourState;
  advance(): TourTransition;
  startDetour(reason?: string): TourTransition;
  resume(): TourTransition;
  reset(steps?: readonly TourStepInput[]): TourState;
  summarize(): string;
};

function cloneStep(step: TourStepInput): TourStep {
  return {
    id: step.id,
    screenId: step.screenId,
    title: step.title,
    targetIds: [...step.targetIds],
    status: step.status ?? "pending",
  };
}

function cloneState(state: TourState): TourState {
  return {
    steps: state.steps.map(cloneStep),
    activeStepId: state.activeStepId,
    interrupted: state.interrupted,
    completed: state.completed,
    detour: state.detour ? { ...state.detour } : null,
  };
}

function isActionable(step: TourStep): boolean {
  return step.status === "pending" || step.status === "active";
}

function firstActionableIndex(steps: readonly TourStep[]): number {
  return steps.findIndex(isActionable);
}

function currentStep(state: TourState): TourStep | null {
  return state.steps.find((step) => step.id === state.activeStepId) ?? null;
}

function stepPosition(state: TourState, step: TourStep): number {
  return state.steps.findIndex((candidate) => candidate.id === step.id) + 1;
}

export function createTourState(steps: readonly TourStepInput[]): TourState {
  const clonedSteps = steps.map(cloneStep);
  let activeStepId = clonedSteps.find((step) => step.status === "active")?.id ?? null;

  if (!activeStepId) {
    const firstIndex = firstActionableIndex(clonedSteps);
    if (firstIndex >= 0) {
      clonedSteps[firstIndex] = { ...clonedSteps[firstIndex], status: "active" };
      activeStepId = clonedSteps[firstIndex].id;
    }
  }

  return {
    steps: clonedSteps,
    activeStepId,
    interrupted: false,
    completed: firstActionableIndex(clonedSteps) === -1,
    detour: null,
  };
}

export function summarizeTourState(state: TourState): string {
  if (state.completed) {
    return "Tour complete. No remaining steps.";
  }

  const current = currentStep(state);
  const remaining = state.steps.filter(isActionable);
  const remainingText = remaining
    .map((step) => `${stepPosition(state, step)}. ${step.title}`)
    .join("; ");

  if (!current) {
    return `No active step. Remaining steps: ${remainingText || "none"}.`;
  }

  const position = stepPosition(state, current);
  const prefix = state.interrupted
    ? `Detour active. Paused at step ${position} of ${state.steps.length}: ${current.title}.`
    : `Current step ${position} of ${state.steps.length}: ${current.title}.`;

  return `${prefix} Remaining steps including current: ${remainingText || "none"}.`;
}

function transition(state: TourState): TourTransition {
  return { state, summary: summarizeTourState(state) };
}

export function advanceStep(state: TourState): TourTransition {
  if (state.completed) {
    return transition(cloneState(state));
  }

  if (state.interrupted) {
    const paused = cloneState(state);
    return {
      state: paused,
      summary: `Cannot advance while a detour is active. ${summarizeTourState(paused)}`,
    };
  }

  const nextState = cloneState(state);
  let activeIndex = nextState.steps.findIndex((step) => step.id === nextState.activeStepId);
  if (activeIndex < 0) {
    activeIndex = firstActionableIndex(nextState.steps);
  }

  if (activeIndex < 0) {
    nextState.completed = true;
    nextState.activeStepId = null;
    return transition(nextState);
  }

  nextState.steps[activeIndex] = { ...nextState.steps[activeIndex], status: "completed" };

  const nextIndex = nextState.steps.findIndex(
    (step, index) => index > activeIndex && isActionable(step)
  );

  if (nextIndex >= 0) {
    nextState.steps[nextIndex] = { ...nextState.steps[nextIndex], status: "active" };
    nextState.activeStepId = nextState.steps[nextIndex].id;
    nextState.completed = false;
  } else {
    nextState.activeStepId = null;
    nextState.completed = true;
  }

  return transition(nextState);
}

export function enterDetour(state: TourState, reason = "Visitor asked a question"): TourTransition {
  if (state.interrupted && state.detour) {
    return transition(cloneState(state));
  }

  const nextState = cloneState(state);
  const pausedStepId = nextState.activeStepId ?? nextState.steps[firstActionableIndex(nextState.steps)]?.id ?? null;

  if (pausedStepId && !nextState.activeStepId) {
    nextState.activeStepId = pausedStepId;
    nextState.steps = nextState.steps.map((step) =>
      step.id === pausedStepId ? { ...step, status: "active" } : step
    );
  }

  nextState.interrupted = true;
  nextState.detour = {
    id: `detour-${pausedStepId ?? "no-active-step"}`,
    reason,
    startedAtStepId: pausedStepId,
  };

  return transition(nextState);
}

export function resumeFromDetour(state: TourState): TourTransition {
  if (!state.interrupted && !state.detour) {
    const unchanged = cloneState(state);
    return {
      state: unchanged,
      summary: `No detour is active. ${summarizeTourState(unchanged)}`,
    };
  }

  const nextState = cloneState(state);
  nextState.interrupted = false;
  nextState.detour = null;
  return transition(nextState);
}

export function resetTour(source: TourState | readonly TourStepInput[]): TourState {
  const steps: readonly TourStepInput[] = "steps" in source ? source.steps : source;
  return createTourState(
    steps.map((step: TourStepInput) => ({
      id: step.id,
      screenId: step.screenId,
      title: step.title,
      targetIds: [...step.targetIds],
    }))
  );
}

export function createTourController(initialSteps: readonly TourStepInput[]): SagaTourController {
  let state = createTourState(initialSteps);

  return {
    getState() {
      return cloneState(state);
    },
    advance() {
      const result = advanceStep(state);
      state = result.state;
      return result;
    },
    startDetour(reason) {
      const result = enterDetour(state, reason);
      state = result.state;
      return result;
    },
    resume() {
      const result = resumeFromDetour(state);
      state = result.state;
      return result;
    },
    reset(steps) {
      state = steps ? createTourState(steps) : resetTour(state);
      return cloneState(state);
    },
    summarize() {
      return summarizeTourState(state);
    },
  };
}
