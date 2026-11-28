"use client";

import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { Button } from "@ui-sdk/react/button";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import * as React from "react";
import { flushSync } from "react-dom";

import { featurePreviewManifest } from "@/demos/feature-preview/manifest";

type ScreenId = "rules" | "preview";
type Agent = ReturnType<typeof createAgent>;
type Result = { ok: boolean; screenId: string; detail: string };
type SwitchKey = "autoDraft" | "externalApproval";
type ApprovalEnd = "approved" | "declined" | "expired" | "cancelled";
export type PendingConfirm = {
  message: string;
  /** Epoch ms when the request auto-declines. */
  expiresAt: number;
  resolve: (approved: boolean, reason?: ApprovalEnd) => void;
};
export interface InboxRulesDemoProps {
  onPendingConfirmChange?: (pending: PendingConfirm | null) => void;
  onHighlight?: (target: { targetId: string; label?: string } | null) => void;
  /** Reports observed outcomes of actions the visitor took directly in the product. */
  onAction?: (entry: Result & { tool?: string }) => void;
}
export interface InboxRulesDemoHandle {
  get_screen_state(): { screenId: string; title: string; targets: string[]; autoDraftOn: boolean; summary: string };
  navigate(screenId: string): Result; highlight(targetId: string, label?: string): Result;
  click(targetId: string): Promise<Result>; reset(): void;
}

export const APPROVAL_TIMEOUT_MS = 30_000;
const PUBLISH_MESSAGE = "Publish Inbox rules to the live inbox?";

const labels: Record<string, string> = {
  "auto-draft-switch": "Auto-draft replies", "external-approval-switch": "Require approval for external emails", "publish-live-btn": "Publish Live",
  "preview-internal-row": "Weekly design sync", "preview-external-row": "Investor intro from Tova", "preview-renewal-row": "Enterprise renewal quote",
};
const emails = [
  { id: "internal", targetId: "preview-internal-row", kind: "Internal", sender: "Maya Chen", subject: labels["preview-internal-row"], snippet: "Design team" },
  { id: "investor", targetId: "preview-external-row", kind: "External", sender: "Tova Lind", subject: labels["preview-external-row"], snippet: "color.capital" },
  { id: "renewal", targetId: "preview-renewal-row", kind: "External", sender: "Alba Reyes", subject: labels["preview-renewal-row"], snippet: "Northwind" },
];

const tabClass = "relative -mb-px h-10 border-b-2 border-transparent px-0.5 text-[14px] font-medium leading-5 text-[#606761] outline-none transition-colors hover:text-[#202321] focus-visible:text-[#202321] focus-visible:underline data-selected:border-[#202321] data-selected:text-[#202321]";
const switchClass = "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-0 p-0.5 mt-0 cursor-pointer bg-[#C9CEC8] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#202321] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FCFCFA] data-checked:bg-[#2E7D57]";
const thumbClass = "ms-0 size-4 shrink-0 rounded-full bg-white shadow-sm transition-transform duration-150 data-checked:translate-x-4 rtl:data-checked:-translate-x-4";

function nextFrame() {
  return new Promise<void>((resolve) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 0)));
}
function visible(element: HTMLElement | null): element is HTMLElement {
  const rect = element?.getBoundingClientRect();
  return !!rect && rect.width > 0 && rect.height > 0;
}
function outcome(kind: string, autoDraft: boolean, externalApproval: boolean) {
  if (kind === "Internal") return autoDraft ? "Auto-draft" : "Manual";
  if (externalApproval) return "Held for approval";
  return autoDraft ? "Auto-draft" : "Manual";
}
function declinedDetail(reason: ApprovalEnd | null) {
  if (reason === "expired") return "Approval request expired after 30 seconds. Rules were not published.";
  if (reason === "cancelled") return "Approval request was cancelled. Rules were not published.";
  return "Visitor declined Publish Live. Rules were not published.";
}

export const InboxRulesDemo = React.forwardRef<InboxRulesDemoHandle, InboxRulesDemoProps>(function InboxRulesDemo({ onPendingConfirmChange, onHighlight, onAction }, ref) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const agentRef = React.useRef<Agent | null>(null);
  const pendingRef = React.useRef<PendingConfirm | null>(null);
  /** Set only after a person approves; consumed by the next Publish Live click. */
  const approvedClickRef = React.useRef(false);
  const lastEndRef = React.useRef<ApprovalEnd | null>(null);
  const confirmationsRef = React.useRef<boolean[]>([]);
  const propsRef = React.useRef({ onPendingConfirmChange, onHighlight, onAction });
  const [screen, setScreen] = React.useState<ScreenId>("rules");
  const [autoDraft, setAutoDraft] = React.useState(false);
  const [externalApproval, setExternalApproval] = React.useState(true);
  const [published, setPublished] = React.useState(false);
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirm | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState(0);
  const stateRef = React.useRef({ screen: "rules" as ScreenId, autoDraft: false, externalApproval: true, published: false });
  React.useEffect(() => { propsRef.current = { onPendingConfirmChange, onHighlight, onAction }; });

  const requestConfirm = React.useCallback((message: string, signal?: AbortSignal) => new Promise<boolean>((resolve) => {
    // A newer request supersedes any older one.
    pendingRef.current?.resolve(false, "cancelled");
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => pending.resolve(false, "cancelled");
    const pending: PendingConfirm = {
      message,
      expiresAt: Date.now() + APPROVAL_TIMEOUT_MS,
      resolve: (approved, reason) => {
        if (settled) return;
        if (approved && Date.now() >= pending.expiresAt) { approved = false; reason = "expired"; }
        settled = true;
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        confirmationsRef.current.push(approved);
        lastEndRef.current = approved ? "approved" : reason ?? "declined";
        if (pendingRef.current === pending) {
          pendingRef.current = null;
          setPendingConfirm(null);
          propsRef.current.onPendingConfirmChange?.(null);
        }
        resolve(approved);
      },
    };
    pendingRef.current = pending;
    setSecondsLeft(APPROVAL_TIMEOUT_MS / 1000);
    setPendingConfirm(pending);
    propsRef.current.onPendingConfirmChange?.(pending);
    timer = setTimeout(() => pending.resolve(false, "expired"), APPROVAL_TIMEOUT_MS);
    if (signal?.aborted) pending.resolve(false, "cancelled");
    else signal?.addEventListener("abort", onAbort, { once: true });
  }), []);

  React.useEffect(() => {
    if (!pendingConfirm) return;
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((pendingConfirm.expiresAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [pendingConfirm]);

  React.useEffect(() => {
    const agent = createAgent({
      allow: async (step, { signal }) => {
        if (!step.confirm) return true;
        const approved = await requestConfirm(step.confirm, signal);
        approvedClickRef.current = approved;
        return approved;
      },
    });
    agentRef.current = agent;
    const unregister = registerTools(agent, { allow: () => true });
    return () => { unregister(); pendingRef.current?.resolve(false, "cancelled"); agentRef.current = null; };
  }, [requestConfirm]);

  function result(ok: boolean, detail: string): Result { return { ok, screenId: stateRef.current.screen, detail }; }
  function findTarget(targetId: string) {
    const escaped = typeof CSS === "undefined" ? targetId.replace(/"/g, '\\"') : CSS.escape(targetId);
    return rootRef.current?.querySelector<HTMLElement>(`[data-saga-target="${escaped}"]`) ?? null;
  }
  function setScreenObserved(next: ScreenId) {
    stateRef.current.screen = next;
    flushSync(() => setScreen(next));
  }
  function navigate(screenId: string): Result {
    if (screenId !== "rules" && screenId !== "preview") return result(false, `Cannot navigate to "${screenId}" because it is not a demo screen.`);
    setScreenObserved(screenId); propsRef.current.onHighlight?.(null);
    return result(true, `Observed: ${screenId === "rules" ? "Rules" : "Inbox"} screen is showing.`);
  }
  function highlight(targetId: string, label?: string): Result {
    const element = findTarget(targetId);
    if (!visible(element)) return result(false, `Cannot highlight "${targetId}" because it is not visible on this screen.`);
    propsRef.current.onHighlight?.({ targetId, label: label ?? labels[targetId] ?? targetId });
    return result(true, `Observed: ${label ?? labels[targetId] ?? targetId} is visible for highlighting.`);
  }
  async function inspectSwitch(element: HTMLElement, key: SwitchKey, label: string, expected: boolean) {
    await nextFrame();
    const checked = element.hasAttribute("data-checked");
    return checked === expected && stateRef.current[key] === checked
      ? result(true, `Observed: ${label} is now ${checked ? "on" : "off"}.`)
      : result(false, `${label} did not change in the UI.`);
  }
  async function clickSwitch(targetId: string, key: SwitchKey, label: string): Promise<Result> {
    const element = findTarget(targetId);
    if (!visible(element)) return result(false, `Cannot click "${label}" because it is not visible on this screen.`);
    const agent = agentRef.current;
    let acted: Awaited<ReturnType<Agent["act"]>> | null = null;
    const expected = !stateRef.current[key];
    if (agent) {
      try { acted = await agent.act({ steps: [{ ref: label, action: "setChecked", args: [expected] }] }); } catch {}
    }
    if (acted?.ok) return inspectSwitch(element, key, label, expected);
    element.click();
    return inspectSwitch(element, key, label, expected);
  }
  function publishNow() { stateRef.current.published = true; setPublished(true); }

  /** Every Publish Live click, by a person or an agent, needs an approval first. */
  function onPublishClick() {
    if (approvedClickRef.current) { approvedClickRef.current = false; publishNow(); return; }
    if (stateRef.current.published) { propsRef.current.onAction?.({ ...result(true, "Already published"), tool: "click" }); return; }
    if (pendingRef.current) return;
    void requestConfirm(PUBLISH_MESSAGE).then(async (approved) => {
      if (!approved) { propsRef.current.onAction?.({ ...result(false, declinedDetail(lastEndRef.current)), tool: "click" }); return; }
      if (!stateRef.current.published) publishNow();
      await nextFrame();
      propsRef.current.onAction?.({ ...result(stateRef.current.published, stateRef.current.published ? "Published Inbox rules live after visitor approval." : "Publish Live was approved but the UI did not publish the rules."), tool: "click" });
    });
  }

  async function clickPublish(): Promise<Result> {
    if (pendingRef.current) return result(false, "Publish Live is already waiting for approval.");
    const element = findTarget("publish-live-btn");
    if (!visible(element)) return result(false, "Cannot click Publish Live because it is not visible on this screen.");
    if (stateRef.current.published) return result(true, "Already published");
    const confirmMessage = element.getAttribute("data-agent-confirm") ?? PUBLISH_MESSAGE;
    const confirmationsBefore = confirmationsRef.current.length;
    if (agentRef.current) {
      try { await agentRef.current.act({ steps: [{ ref: "Publish Live", action: "press" }] }); } catch {}
      approvedClickRef.current = false;
      await nextFrame();
      if (stateRef.current.published) return result(true, "Published Inbox rules live after visitor approval.");
      const decisions = confirmationsRef.current.slice(confirmationsBefore);
      if (decisions.includes(false)) return result(false, declinedDetail(lastEndRef.current));
      if (decisions.length > 0) return result(false, "Publish Live did not complete after visitor approval.");
    }
    const approved = await requestConfirm(confirmMessage);
    if (!approved) return result(false, declinedDetail(lastEndRef.current));
    if (stateRef.current.published) return result(true, "Already published");
    approvedClickRef.current = true;
    element.click();
    approvedClickRef.current = false;
    await nextFrame();
    return result(stateRef.current.published, stateRef.current.published ? "Published Inbox rules live after visitor approval." : "Publish Live was approved but the UI did not publish the rules.");
  }
  async function click(targetId: string): Promise<Result> {
    if (targetId === "rules-tab") return navigate("rules");
    if (targetId === "preview-tab") return navigate("preview");
    if (targetId === "auto-draft-switch") return clickSwitch(targetId, "autoDraft", labels[targetId]);
    if (targetId === "external-approval-switch") return clickSwitch(targetId, "externalApproval", labels[targetId]);
    if (targetId === "publish-live-btn") return clickPublish();
    return result(false, `Target "${targetId}" is visible for inspection but has no safe click action.`);
  }
  function reset() {
    pendingRef.current?.resolve(false, "cancelled");
    approvedClickRef.current = false;
    stateRef.current = { screen: "rules", autoDraft: false, externalApproval: true, published: false };
    flushSync(() => { setScreen("rules"); setAutoDraft(false); setExternalApproval(true); setPublished(false); setPendingConfirm(null); });
    propsRef.current.onHighlight?.(null);
  }
  React.useImperativeHandle(ref, () => ({
    get_screen_state() {
      const current = featurePreviewManifest.screens.find((item) => item.id === stateRef.current.screen) ?? featurePreviewManifest.screens[0];
      const summary = stateRef.current.screen === "rules"
        ? `${stateRef.current.published ? "Published live" : "Draft mode"}. Auto-draft is ${stateRef.current.autoDraft ? "on" : "off"}; external approval is ${stateRef.current.externalApproval ? "on" : "off"}.`
        : emails.map((email) => `${email.subject}: ${outcome(email.kind, stateRef.current.autoDraft, stateRef.current.externalApproval)}`).join("; ");
      return { screenId: current.id, autoDraftOn: stateRef.current.autoDraft, title: current.title, targets: current.targets.map((target) => target.id), summary };
    },
    navigate, highlight, click, reset,
  }));

  const switchRows = [
    { key: "autoDraft" as const, label: labels["auto-draft-switch"], description: "Prepares drafts for routine threads. Nothing sends automatically.", checked: autoDraft, setChecked: setAutoDraft, targetId: "auto-draft-switch" },
    { key: "externalApproval" as const, label: labels["external-approval-switch"], description: "Holds customer, investor, and vendor replies until a person approves them.", checked: externalApproval, setChecked: setExternalApproval, targetId: "external-approval-switch" },
  ];

  function answerApproval(approved: boolean) {
    flushSync(() => pendingRef.current?.resolve(approved));
  }

  return (
    <div ref={rootRef} className="flex h-full min-h-[34rem] flex-col bg-[#FCFCFA] text-[#202321]">
      <Tabs value={screen} onValueChange={(value) => { if (value === "rules" || value === "preview") setScreenObserved(value); }} className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-[#DFE3DE]">
          <div className="mx-auto w-full max-w-[640px] px-8">
            <header className="flex items-end justify-between gap-4 pt-7">
              <div>
                <p className="text-[12px] leading-[17px] text-[#606761]">Settings</p>
                <h2 className="mt-0.5 text-[24px] font-semibold leading-[30px] tracking-[-0.01em]">Inbox rules</h2>
              </div>
            </header>
            <TabsList aria-label="Inbox rules sections" className="mt-5 flex gap-6">
              <TabsTab value="rules" data-saga-target="rules-tab" className={tabClass}>Rules</TabsTab>
              <TabsTab value="preview" data-saga-target="preview-tab" className={tabClass}>Inbox</TabsTab>
            </TabsList>
          </div>
        </div>

        <TabsPanel value="rules" className="min-h-0 flex-1 overflow-y-auto outline-none">
          <div className="mx-auto w-full max-w-[640px] px-8 py-6">
            <h3 className="text-[16px] font-semibold leading-[22px]">Reply automation</h3>
            <p className="mt-1 text-[12px] leading-[17px] text-[#606761]">Changes stay in draft until a person publishes them.</p>
            <div className="mt-3 border-y border-[#DFE3DE]">
              {switchRows.map((row) => (
                <label key={row.key} className="flex min-h-14 cursor-pointer items-center justify-between gap-6 border-b border-[#DFE3DE] py-2.5 last:border-b-0">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium leading-5">{row.label}</span>
                    <span className="mt-0.5 block text-[12px] leading-[17px] text-[#606761]">{row.description}</span>
                  </span>
                  <Switch checked={row.checked} onCheckedChange={(next) => { stateRef.current[row.key] = next; row.setChecked(next); stateRef.current.published = false; setPublished(false); }} data-saga-target={row.targetId} aria-label={row.label} className={switchClass}><SwitchThumb className={thumbClass} /></Switch>
                </label>
              ))}
            </div>

            <footer className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p id="publish-approval-state" role="status" className="text-[12px] leading-[17px] text-[#606761]">
                {published ? "Rules are live." : "Changes are not saved yet. Push Publish to save."}
              </p>
              <div className="relative ml-auto flex items-center gap-2">
                <Button
                  data-saga-target="publish-live-btn"
                  data-agent-confirm={PUBLISH_MESSAGE}
                  disabled={published}
                  aria-describedby="publish-approval-state"
                  aria-hidden={pendingConfirm ? true : undefined}
                  tabIndex={pendingConfirm ? -1 : undefined}
                  onClick={onPublishClick}
                  className={`h-9 shrink-0 rounded-[8px] border-0 bg-[#202321] px-3.5 text-[14px] font-medium text-[#FCFCFA] outline-none transition-colors hover:bg-[#363A37] focus-visible:ring-2 focus-visible:ring-[#202321] focus-visible:ring-offset-2 disabled:bg-[#E7F3EA] disabled:text-[#2F6B47] ${pendingConfirm ? "pointer-events-none absolute right-0 opacity-0" : ""}`}
                >
                  {published ? "Published" : "Publish Live"}
                </Button>
                {pendingConfirm && (
                  <div role="group" aria-label={pendingConfirm.message} className="flex items-center gap-2">
                    <span role="timer" aria-label={`${secondsLeft} seconds left to confirm`} className="w-7 text-right text-[12px] tabular-nums text-[#606761]">{secondsLeft}s</span>
                    <Button onClick={() => answerApproval(false)} className="h-9 rounded-[8px] border-0 bg-transparent px-2.5 text-[13px] text-[#606761] transition-colors hover:bg-[#EEF0EC] focus-visible:ring-2 focus-visible:ring-[#202321]">
                      <span aria-hidden="true">✕</span> Cancel
                    </Button>
                    <Button onClick={() => answerApproval(true)} className="h-9 rounded-[8px] border-0 bg-[#286B4A] px-3 text-[13px] text-white transition-colors hover:bg-[#21583D] focus-visible:ring-2 focus-visible:ring-[#286B4A]">
                      <span aria-hidden="true">✓</span> Confirm
                    </Button>
                  </div>
                )}
              </div>
            </footer>
          </div>
        </TabsPanel>

        <TabsPanel value="preview" className="min-h-0 flex-1 overflow-y-auto outline-none">
          <div className="mx-auto w-full max-w-[640px] px-8 py-6">
            <div className="border-y border-[#DFE3DE]">
              {emails.map((email) => {
                const badge = outcome(email.kind, autoDraft, externalApproval);
                const tone = badge === "Auto-draft" ? "bg-[#E7F3EA] text-[#2F6B47]" : badge === "Held for approval" ? "bg-[#FBF3DC] text-[#8A6212]" : "bg-[#EEF0EC] text-[#5B615D]";
                return (
                  <article key={email.id} data-saga-target={email.targetId} className="grid h-12 grid-cols-[132px_minmax(0,1fr)_auto] items-center gap-4 rounded-[6px] border-b border-[#DFE3DE] px-2 last:border-b-0">
                    <span className="truncate text-[14px] font-medium leading-5">{email.sender}</span>
                    <span className="min-w-0 truncate text-[14px] leading-5">
                      <span className="font-medium">{email.subject}</span>
                      <span className="ml-2 text-[#8A908B]">{email.kind}, {email.snippet}</span>
                    </span>
                    <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium ${tone}`}>{badge}</span>
                  </article>
                );
              })}
            </div>
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
});
