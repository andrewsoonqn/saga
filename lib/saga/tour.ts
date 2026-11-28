export type TourStepStatus = "pending" | "active" | "completed" | "skipped";

export type TourStep = {
  id: string;
  screenId: string;
  title: string;
  targetIds: string[];
  status: TourStepStatus;
};

export type TourState = {
  steps: TourStep[];
  activeStepId: string | null;
  interrupted: boolean;
  completed: boolean;
};
