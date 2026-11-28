import { SagaStage } from "@/components/saga/SagaStage";

type DemoPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function DemoPage({ params }: DemoPageProps) {
  const { slug } = await params;

  return <SagaStage demoSlug={slug} />;
}
