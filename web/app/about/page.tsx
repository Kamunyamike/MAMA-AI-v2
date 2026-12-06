import { Button, Card, Disclaimer, PageHeader, Table } from "@/components/ui";

const MODULES: [string, string, string, string][] = [
  ["Placental malaria risk", "Placental biomarkers + image embedding", "Parity, age, RDT, IPTp, ITN, HIV, Hb", "Prototype (simulation)"],
  ["Fetal growth restriction", "Biometry (HC, AC, FL), estimated fetal weight trajectory", "SFH, GA, maternal size, prior LBW", "Planned"],
  ["Placental insufficiency", "Umbilical / uterine artery Doppler indices, placental texture", "BP, prior outcomes", "Planned (needs Doppler-capable probes)"],
  ["Pre-eclampsia", "Uterine artery Doppler", "BP series, proteinuria, parity, history", "Planned"],
  ["Maternal anaemia", "Not image-based", "Hb series, malaria, nutrition (MUAC), IPTp", "Rule layer exists; model planned"],
  ["Neonatal risk", "Fetal growth and placental findings", "Gestation at birth, CTG where available", "Planned"],
  ["Maternal mortality surveillance", "Not image-based", "Aggregated referrals, red flags, outcomes by facility", "Analytics layer exists"],
];

export default function About() {
  return (
    <>
      <PageHeader eyebrow="About MAMA-AI" title="Maternal Assessment and Malaria Analytics using AI"
        desc="A research-grade proof of concept for turning portable ultrasound into an intelligent, community-based maternal screening tool. First use case: placental malaria risk assessment in Kenya's Lake endemic region." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="The problem">
          <p className="text-sm">Placental malaria is often silent and found only after delivery. It drives maternal anaemia, low birthweight, preterm birth and stillbirth. Community health workers carry out much of antenatal care at home, far from ultrasound and sonographers.</p>
        </Card>
        <Card title="The innovation: Scan-to-Insight">
          <p className="text-sm">MAMA-AI is an ecosystem, not a single model: portable ultrasound → digital image → cloud upload → AI processing → risk assessment → referral recommendation → CHW support → tracked referral outcome. Every step is auditable and each new clinical question plugs into the same pipeline.</p>
        </Card>
        <Card title="What is real and what is simulated">
          <ul className="list-disc pl-5 text-sm">
            <li><b>Real and tested:</b> the software (frontend, FastAPI backend, database, access control, audit chain), the image standardisation layer, the model architectures and training pipeline.</li>
            <li><b>Simulated:</b> every ultrasound image (procedural generator), every patient (fictional), the reference model&apos;s coefficients (illustrative directions of effect) and referral outcomes.</li>
            <li><b>Not yet existing:</b> a dataset that pairs placental ultrasound with placental-malaria labels. Creating it with KEMRI is the core research contribution.</li>
          </ul>
        </Card>
        <Card title="Who uses it">
          <Table head={["Role", "Main tasks"]}>
            <tr><td>Community health worker</td><td>Register with consent, record ANC data, scan, read advice, refer</td></tr>
            <tr><td>Clinician</td><td>Review AI output, manage incoming referrals, record outcomes</td></tr>
            <tr><td>Administrator</td><td>Users, facilities, model registry, audit trail, data quality</td></tr>
            <tr><td>Researcher</td><td>Studies, enrolment, dataset registry, annotation, evaluations, de-identified exports</td></tr>
          </Table>
        </Card>
      </div>
      <Card title="Future modules on the same platform">
        <Table head={["Module", "Imaging inputs", "Clinical inputs", "Status"]}>{MODULES.map((m) => <tr key={m[0]}>{m.map((c, i) => <td key={i} className={i === 0 ? "font-semibold" : "text-sm"}>{c}</td>)}</tr>)}</Table>
        <p className="text-sm text-ink-3">Each module is a model plug-in registered in the model registry with its own inputs, outputs and thresholds; capture, storage, consent, audit, dashboards and referral are shared.</p>
      </Card>
      <Card title="Ethics and governance">
        <p className="text-sm">Research use only, under KEMRI SERU approval, a NACOSTI licence and the Kenya Data Protection Act 2019. Outputs are hidden from care decisions during accuracy studies; national ANC and malaria-in-pregnancy guidelines always apply. See the research dossier for the full proposal, dataset assessment and KEMRI pathway.</p>
        <div className="flex gap-2"><Button href="/research/">Research dashboard</Button><Button href="/scanner/" variant="primary">Try the simulator</Button></div>
      </Card>
      <Disclaimer />
    </>
  );
}
