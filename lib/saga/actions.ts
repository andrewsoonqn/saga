export type ScreenState = {
  screenId: string;
  title: string;
  targets: string[];
  summary: string;
};

export type ActionResult = {
  ok: boolean;
  screenId: string;
  detail: string;
};

export interface SagaUiBridge {
  get_screen_state(): ScreenState;
  navigate(screenId: string): ActionResult;
  highlight(targetId: string, label?: string): ActionResult;
  click(targetId: string): ActionResult;
}
