# User guide (pilot roles)

> MAMA-AI is a research prototype. It estimates a risk; it does not diagnose. Follow national malaria-in-pregnancy and ANC guidelines and clinical judgement in every case.

## Signing in
Open the address your study team gave you. In a demo, the left panel shows **Demo mode** and four role buttons (CHW, Clinician, Admin, Research). On a study server, choose **Connect to backend API**, enter the server address, your email and password. Your role comes from your account.

## Community Health Promoter (CHP / CHW)
1. **Register the mother** (Patient registration). Read the consent script, tick consent, then fill age, gravidity, parity, HIV status, area. Gestational age, haemoglobin, malaria RDT, IPTp doses, MUAC and fundal height go on the visit. Saving takes you to the scanner.
2. **Scan** (Virtual scanner). Apply gel and place the probe on the abdomen over the placenta. Move the probe slider until the placenta band is in view and the **frame quality** bar turns green. Press **Capture frame**, or **Guided sweep + auto-capture** to let the app keep the best frame.
3. **Upload and analyse**. The app checks the image quality first. A poor image is not used, and the estimate falls back to clinical data alone (shown as "image not used").
4. **Read the result**. Low: continue routine ANC. Moderate: discuss at the next visit and repeat the RDT if indicated. High, or any red flag (severe anaemia, fever with positive RDT, bleeding): **send the referral** from the same screen. The receiving facility sees it immediately.
5. **CHW portal** lists the mothers due for follow-up and the referrals you sent, with their status.

## Clinician (receiving facility)
* **Referrals** board: pending → acknowledged → arrived → completed (or declined with a reason). Record what was done.
* **Risk assessment**: see the probability, the contributors (what pushed the estimate up or down), the image findings with the placenta outline, and the recommendation. Record **agree / disagree** with a note. This feedback is used for model evaluation.
* **Patient dashboard / history**: all visits, scans and estimates for one mother over time.

## Administrator
Users and roles, facilities, the active model version (the server shows which model produced every estimate), and the audit log. **Verify audit chain** checks that no audit entry has been altered or deleted.

## Researcher
Studies (target and actual enrolment, consent version, ethics reference), the ranked dataset registry with licence and access status, annotation tasks (placenta masks, quality labels, with inter-rater agreement), and model evaluations (synthetic runs are labelled). Researchers see pseudonymous study IDs only; names, phone numbers and villages are not shown.

## Good scanning practice
Full bladder is not needed. Scan at 20 weeks or later. Hold the probe still for one second before capturing. Avoid the umbilicus shadow. Use depth 14–16 cm for an anterior placenta. If the placenta is posterior and not seen, record "not visualised": the estimate will use clinical data only.

## When something goes wrong
* "Server: …" message: the server refused or could not be reached. Your work in the form is kept. Try again when connected.
* No mothers listed in the scanner: register one first.
* Quality never turns green: increase gain a little, reduce depth, re-apply gel.
