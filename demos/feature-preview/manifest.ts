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

export type DemoManifest = {
  slug: "feature-preview";
  title: string;
  screens: readonly DemoScreenManifest[];
};

export const featurePreviewManifest = {
  slug: "feature-preview",
  title: "Feature preview demo",
  screens: [
    {
      id: "overview",
      title: "Overview",
      summary: "Placeholder screen for the locked demo feature path.",
      targets: [
        {
          id: "primary-action",
          label: "Primary action",
          action: "click",
        },
      ],
    },
  ],
} as const satisfies DemoManifest;
