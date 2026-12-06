import { HeroScanner } from "@/components/HeroScanner";
import { PipelineDiagram } from "@/components/PipelineDiagram";
import { Button, Card, Disclaimer, Kpi } from "@/components/ui";

export default function Landing() {
  return (
    <>
      <section className="grid items-center gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-accent">Maternal Assessment and Malaria Analytics using AI</div>
          <h1 className="text-[38px] font-semibold leading-tight">Scan-to-Insight: portable ultrasound that tells a community health worker what to do next</h1>
          <p className="max-w-[58ch] text-[17px] text-ink-2">A CHW scans the placenta with a handheld probe at a home visit. MAMA-AI standardises the image, finds the placenta, combines what it sees with the mother&apos;s antenatal record and returns a placental-malaria risk estimate with a referral recommendation, then tracks the referral to its outcome.</p>
          <div className="flex flex-wrap gap-2"><Button variant="primary" href="/scanner/">Start the scan simulation</Button><Button href="/chw/">Open CHW portal</Button><Button variant="ghost" href="/about/">How it works</Button></div>
          <p className="text-[13px] text-ink-3">Everything here runs on simulated ultrasound and fictional example patients. Nothing on this site is a clinical result.</p>
        </div>
        <HeroScanner />
      </section>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi value="12.7 M" label="pregnancies exposed to malaria in Africa in 2022" sub="WHO World Malaria Report 2023" />
        <Kpi value="17.4%" tone="warn" label="low birthweight in malaria-affected pregnancies" sub="Meta-analysis of 31 studies (PMC11403273)" />
        <Kpi value="< 80%" tone="ok" label="Kenya IPTp-SP3 coverage vs national target" sub="Population Council Kenya" />
        <Kpi value="0" tone="crit" label="public datasets pairing placental ultrasound with malaria labels" sub="MAMA-AI dataset assessment, Dec 2026" />
      </section>
      <Card title="Scan-to-Insight pipeline" aside="The innovation is the ecosystem, not a standalone model"><PipelineDiagram /></Card>
      <section className="grid gap-4 md:grid-cols-3">
        <Card title="1 · Acquire"><p className="text-sm">Handheld probe (Butterfly iQ, Philips Lumify class) on a phone. A guided sweep picks the best placental frame and checks quality before upload. Works offline, syncs when there is signal.</p></Card>
        <Card title="2 · Analyse"><p className="text-sm">Standardisation removes device differences. A U-Net finds the placenta; biomarkers and an image embedding are fused with clinical risk factors through a quality-aware gate.</p></Card>
        <Card title="3 · Act"><p className="text-sm">Risk category with reasons, red-flag rules that override the model, a referral to the nearest facility with ultrasound, and clinician review that feeds model monitoring.</p></Card>
      </section>
      <Card title="One platform, more conditions later">
        <p className="text-sm text-ink-2">Placental malaria is the first module. The same capture, storage, inference and referral pipeline is built to add fetal growth restriction, placental insufficiency, pre-eclampsia, maternal anaemia, neonatal risk and maternal-mortality surveillance as new model plug-ins, without redesigning the platform.</p>
      </Card>
      <Disclaimer />
    </>
  );
}
