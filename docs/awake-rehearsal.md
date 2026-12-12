# Awake surgery rehearsal

Select a case and its task battery in the [awake simulator](/labs/awake-sim), then choose **Rehearse surgery**. The [direct rehearsal link](/labs/awake-sim?rehearsal=1) opens the first practice case with its preset battery. Add `&case=right-parietal` for the spatial attention case. In graded mode the learner picks the battery first. The guided walkthrough still teaches the controls separately.

## What to try

1. Read the fictional patient's priority and compare the booked side with the three MNI152 slices. A mismatch keeps the team in the time-out.
2. Check contact and comfort as the patient wakes. Presenting the task too soon produces a missed cue. Resolve it before recording a response.
3. Watch a response without stimulation for each selected task. Repeat an item to sample another prompt. The contact exchange also gives a short speech sample to compare later.
4. Inspect the starting ECoG strip and direct cortical motor evoked potential (dMEP) trace. Entering the field starts the existing awake clock.
5. Map cortex in the 3D view. Make your own call on the observed response. A pre-resection review lets you return to mapping or enter the cavity. The graded simulation retains its calibration and mapping requirements.
6. During resection, watch for changes in continuous speech, dMEP, ECoG and the operative field. **Team check** freezes the field and the current strip for a teaching pause. Compare motor amplitude and speech separately. A stable motor trace can coincide with a change in simulated speech. A return to the field discards the unfinished readback.
7. Use **Close Cavity** for a final team review. Record why you stopped or return to the field. The debrief and downloaded JSON include the baseline attempts, completed readbacks, timing and stopping reason. Expiry records an interrupted case without inventing a sign-out.

## Teaching boundaries

The scenario compresses positioning, anaesthesia, exposure and closure. It assumes preoperative familiarisation. The dialogue, timing and response choices are fictional. The case engine supplies the monitored states. The rehearsal uses a scripted phrase to illustrate its continuous speech status. A motor comparison describes the displayed percentage and carries no new alarm threshold or diagnosis. The rehearsal adds no points or penalties. It uses group reference anatomy and requires independent clinical review before any use in training assessment.

The patient exchanges draw on the sections on comfort and familiar tasks in the Japan Awake Surgery Conference [Guidelines for Awake Surgery](https://www.awake-surgery.jp/wp-content/uploads/2024/01/Guidelines-for-Awake-Surgery.pdf#page=4). The briefing and closing exchange borrow the team pauses in the [WHO safe surgery guidance](https://iris.who.int/bitstream/handle/10665/44185/9789241598552_eng.pdf#page=117). The reference comparison and shared monitoring discussion draw on [ACNS Guideline 11A](https://www.acns.org/pdf/guidelines/Guideline-11A.pdf#page=4). The seven steps and readback choices are Hodos teaching decisions. The rehearsal is neither a clinical checklist nor a model of anaesthetic management.

## Verification

Run `npm test`. On a local export served by `scripts/serve-hodos.py`, run `node tests/perf/awake_rehearsal.mjs --url=http://127.0.0.1:51038`. The desktop scenario uses real projected canvas clicks and the phone scenario exercises a right-sided graded case at double pixel density. The separate `tests/perf/awake_sim.mjs` suite covers the standard workflow and guided practice.
