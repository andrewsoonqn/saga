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
export type PendingConfirm = { message: string; resolve: (approved: boolean) => void };
export interface InboxRulesDemoProps {
  onPendingConfirmChange?: (pending: PendingConfirm | null) => void;
  onHighlight?: (target: { targetId: string; label?: string } | null) => void;
}
export interface InboxRulesDemoHandle {
  get_screen_state(): { screenId: string; title: string; targets: string[]; summary: string };
  navigate(screenId: string): Result; highlight(targetId: string, label?: string): Result;
  click(targetId: string): Promise<Result>; reset(): void;
}
const labels: Record<string, string> = {
  "auto-draft-switch": "Auto-draft replies", "external-approval-switch": "Require approval for external emails", "publish-live-btn": "Publish Live",
  "preview-internal-row": "Weekly design sync", "preview-external-row": "Investor intro — Color / Tova", "preview-renewal-row": "Enterprise renewal quote",
};
const emails = [
  { id: "internal", targetId: "preview-internal-row", kind: "Internal", subject: labels["preview-internal-row"], detail: "Maya Chen • design team" },
  { id: "investor", targetId: "preview-external-row", kind: "External", subject: labels["preview-external-row"], detail: "Tova • color.capital" },
  { id: "renewal", targetId: "preview-renewal-row", kind: "External", subject: labels["preview-renewal-row"], detail: "Alba Reyes • Northwind" },
];
const tabClass = "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-neutral-500 outline-none hover:text-neutral-950 focus-visible:border-neutral-400 data-selected:border-neutral-950 data-selected:text-neutral-950";
const switchClass = "relative inline-flex h-7 w-12 shrink-0 rounded-full bg-neutral-300 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 data-checked:bg-emerald-600";
const thumbClass = "absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform data-checked:translate-x-5";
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
export const InboxRulesDemo = React.forwardRef<InboxRulesDemoHandle, InboxRulesDemoProps>(function InboxRulesDemo({ onPendingConfirmChange, onHighlight }, ref) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const agentRef = React.useRef<Agent | null>(null);
  const pendingRef = React.useRef<PendingConfirm | null>(null);
  const confirmationsRef = React.useRef<boolean[]>([]);
  const propsRef = React.useRef({ onPendingConfirmChange, onHighlight });
  const [screen, setScreen] = React.useState<ScreenId>("rules");
  const [autoDraft, setAutoDraft] = React.useState(false);
  const [externalApproval, setExternalApproval] = React.useState(true);
  const [published, setPublished] = React.useState(false);
  const stateRef = React.useRef({ screen: "rules" as ScreenId, autoDraft: false, externalApproval: true, published: false });
  React.useEffect(() => { propsRef.current = { onPendingConfirmChange, onHighlight }; });
  const requestConfirm = React.useCallback((message: string, signal?: AbortSignal) => new Promise<boolean>((resolve) => {
    if (!propsRef.current.onPendingConfirmChange) {
      const approved = window.confirm(message); confirmationsRef.current.push(approved); resolve(approved); return;
    }
    pendingRef.current?.resolve(false);
    let settled = false;
    const pending: PendingConfirm = {
      message,
      resolve: (approved) => {
        if (settled) return;
        settled = true; confirmationsRef.current.push(approved);
        if (pendingRef.current === pending) pendingRef.current = null;
        propsRef.current.onPendingConfirmChange?.(null); resolve(approved);
      },
    };
    pendingRef.current = pending;
    propsRef.current.onPendingConfirmChange(pending);
    signal?.addEventListener("abort", () => pending.resolve(false), { once: true });
  }), []);
  React.useEffect(() => {
    const agent = createAgent({ allow: (step, { signal }) => (step.confirm ? requestConfirm(step.confirm, signal) : true) });
    agentRef.current = agent;
    const unregister = registerTools(agent, { allow: () => true });
    return () => { unregister(); pendingRef.current?.resolve(false); agentRef.current = null; };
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
    return result(true, `Observed: ${screenId === "rules" ? "Rules" : "Preview"} screen is showing.`);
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
  async function clickPublish(): Promise<Result> {
    const element = findTarget("publish-live-btn");
    if (!visible(element)) return result(false, "Cannot click Publish Live because it is not visible on this screen.");
    if (stateRef.current.published) return result(true, "Observed: rules are already published live.");
    const confirmMessage = element.getAttribute("data-agent-confirm") ?? "Publish autopilot rules to your live inbox?";
    const confirmationsBefore = confirmationsRef.current.length;
    if (agentRef.current) {
      try { await agentRef.current.act({ steps: [{ ref: "Publish Live", action: "press" }] }); } catch {}
      await nextFrame();
      if (stateRef.current.published) return result(true, "Published rules live after visitor approval");
      const decisions = confirmationsRef.current.slice(confirmationsBefore);
      if (decisions.includes(false)) return result(false, "Visitor declined Publish Live");
      if (decisions.length > 0) return result(false, "Publish Live did not complete after visitor approval.");
    }
    const approved = await requestConfirm(confirmMessage);
    if (!approved) return result(false, "Visitor declined Publish Live");
    element.click();
    await nextFrame();
    return result(stateRef.current.published, stateRef.current.published ? "Published rules live after visitor approval" : "Publish Live was approved but the UI did not publish the rules.");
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
    pendingRef.current?.resolve(false);
    stateRef.current = { screen: "rules", autoDraft: false, externalApproval: true, published: false };
    flushSync(() => { setScreen("rules"); setAutoDraft(false); setExternalApproval(true); setPublished(false); });
    propsRef.current.onHighlight?.(null);
  }
  React.useImperativeHandle(ref, () => ({
    get_screen_state() {
      const current = featurePreviewManifest.screens.find((item) => item.id === stateRef.current.screen) ?? featurePreviewManifest.screens[0];
      const summary = stateRef.current.screen === "rules"
        ? `${stateRef.current.published ? "Published Live" : "Draft Mode"}. Auto-draft is ${stateRef.current.autoDraft ? "on" : "off"}; external approval is ${stateRef.current.externalApproval ? "on" : "off"}.`
        : emails.map((email) => `${email.subject}: ${outcome(email.kind, stateRef.current.autoDraft, stateRef.current.externalApproval)}`).join("; ");
      return { screenId: current.id, title: current.title, targets: current.targets.map((target) => target.id), summary };
    },
    navigate, highlight, click, reset,
  }));
  const switchRows = [
    { key: "autoDraft" as const, label: labels["auto-draft-switch"], description: "Prepares drafts for routine inbox threads. Nothing sends automatically.", checked: autoDraft, setChecked: setAutoDraft, targetId: "auto-draft-switch" },
    { key: "externalApproval" as const, label: labels["external-approval-switch"], description: "Holds customer, investor, and vendor replies until a person approves them.", checked: externalApproval, setChecked: setExternalApproval, targetId: "external-approval-switch" },
  ];
  return (
    <div ref={rootRef} className="flex h-full min-h-[34rem] flex-col bg-[#f6f4ef] text-neutral-950">
      <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500">Relay</p><h2 className="mt-1 text-xl font-semibold tracking-tight">AI Inbox Rules</h2></div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${published ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-700"}`}>{published ? "Published Live" : "Draft Mode"}</span>
      </header>
      <Tabs value={screen} onValueChange={(value) => { if (value === "rules" || value === "preview") setScreenObserved(value); }} className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-neutral-200 bg-white px-6">
          <TabsList aria-label="Inbox rules sections" className="flex gap-1"><TabsTab value="rules" data-saga-target="rules-tab" className={tabClass}>Rules</TabsTab><TabsTab value="preview" data-saga-target="preview-tab" className={tabClass}>Preview</TabsTab></TabsList>
        </div>
        <TabsPanel value="rules" className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mx-auto flex max-w-2xl flex-col gap-4">
            {switchRows.map((row) => (
              <label key={row.key} className="flex items-center justify-between gap-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
                <span><span className="block text-sm font-semibold">{row.label}</span><span className="mt-1 block text-sm text-neutral-600">{row.description}</span></span>
                <Switch checked={row.checked} onCheckedChange={(next) => { stateRef.current[row.key] = next; row.setChecked(next); }} data-saga-target={row.targetId} aria-label={row.label} className={switchClass}><SwitchThumb className={thumbClass} /></Switch>
              </label>
            ))}
            <div className="flex items-center justify-between rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <div><p className="text-sm font-semibold">Ready when you are</p><p className="mt-1 text-sm text-neutral-600">Publishing applies these rules to the live inbox.</p></div>
              <Button data-saga-target="publish-live-btn" data-agent-confirm="Publish autopilot rules to your live inbox?" disabled={published} onClick={publishNow} className="rounded-lg bg-neutral-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300">{published ? "Live" : "Publish Live"}</Button>
            </div>
          </div>
        </TabsPanel>
        <TabsPanel value="preview" className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            <div><h3 className="text-lg font-semibold">Live outcome preview</h3><p className="mt-1 text-sm text-neutral-600">Badges update from the two rules before anything reaches the live inbox.</p></div>
            <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
              {emails.map((email) => {
                const badge = outcome(email.kind, autoDraft, externalApproval);
                return (
                  <article key={email.id} data-saga-target={email.targetId} className="flex items-center justify-between gap-4 border-b border-neutral-200 px-5 py-4 last:border-b-0">
                    <div className="min-w-0"><div className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wide ${email.kind === "Internal" ? "bg-sky-100 text-sky-800" : "bg-orange-100 text-orange-800"}`}>{email.kind}</span><h4 className="truncate text-sm font-semibold">{email.subject}</h4></div><p className="mt-1 truncate text-sm text-neutral-600">{email.detail}</p></div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${badge === "Auto-draft" ? "bg-emerald-100 text-emerald-800" : badge === "Held for approval" ? "bg-amber-100 text-amber-800" : "bg-neutral-200 text-neutral-700"}`}>{badge}</span>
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
