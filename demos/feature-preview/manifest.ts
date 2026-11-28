export type DemoTargetManifest = {
  id: string;
  label: string;
  action: "navigate" | "highlight" | "click";
};

export type DemoScreenManifest = {
  id: string;
  title: string;
  summary: string;
  targets: readonly DemoTargetManifest[];
};

export type DemoTourStep = {
  id: string;
  screenId: string;
  title: string;
  targetIds: string[];
};

export type DemoManifest = {
  slug: "feature-preview";
  title: string;
  screens: readonly DemoScreenManifest[];
  tourSteps: readonly DemoTourStep[];
};

export const tourSteps: DemoTourStep[] = [
  {
    id: "show-rules",
    screenId: "rules",
    title: "Show the two inbox autopilot rules",
    targetIds: ["auto-draft-switch", "external-approval-switch"],
  },
  {
    id: "preview-outcomes",
    screenId: "preview",
    title: "Preview how internal and external emails are handled",
    targetIds: ["preview-internal-row", "preview-external-row", "preview-renewal-row"],
  },
  {
    id: "publish-live",
    screenId: "rules",
    title: "Ask the visitor to approve publishing the rules live",
    targetIds: ["publish-live-btn"],
  },
];

export const featurePreviewManifest = {
  slug: "feature-preview",
  title: "AI Inbox Rules feature preview",
  screens: [
    {
      id: "rules",
      title: "Rules",
      summary: "Two autopilot rules control whether drafts are prepared and whether external mail needs approval.",
      targets: [
        { id: "auto-draft-switch", label: "Auto-draft replies", action: "click" },
        { id: "external-approval-switch", label: "Require approval for external emails", action: "click" },
        { id: "publish-live-btn", label: "Publish Live", action: "click" },
      ],
    },
    {
      id: "preview",
      title: "Preview",
      summary: "Three sample emails show the outcome of the current rules before anything reaches the live inbox.",
      targets: [
        { id: "preview-internal-row", label: "Weekly design sync", action: "highlight" },
        { id: "preview-external-row", label: "Investor intro — Color / Tova", action: "highlight" },
        { id: "preview-renewal-row", label: "Enterprise renewal quote", action: "highlight" },
      ],
    },
  ],
  tourSteps,
} as const satisfies DemoManifest;
