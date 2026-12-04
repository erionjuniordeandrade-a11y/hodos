// Deterministic 3D Debrief Timeline Replay keyframe builder.
// Pure browser-native ESM; zero DOM dependencies.

/**
 * Deterministically construct 3D Debrief Timeline Replay keyframes from state.timeline.
 * Works identically on live FSM state or a deserialized exportSessionLog() object.
 */
export function buildReplayFrames(state) {
  const timeline = Array.isArray(state?.timeline) ? state.timeline : [];
  const cumulativeResected = [];
  const resectedSeen = new Set();
  let cumulativeTags = [];
  let lastBrainShiftMm = 0;
  let lastMepPct = 100;
  let lastAmplitudeMa = 1.5;
  let lastTool = 'bipolar';

  return timeline.map((ev, index) => {
    const detail = ev.detail ?? {};

    if (ev.action === 'RESECT_VOXELS' && Array.isArray(detail.removedIds)) {
      for (const vid of detail.removedIds) {
        if (!resectedSeen.has(vid)) {
          resectedSeen.add(vid);
          cumulativeResected.push(vid);
        }
      }
    }

    if (ev.action === 'PLACE_TAG' && detail.id) {
      cumulativeTags = [
        ...cumulativeTags,
        {
          id: detail.id,
          number: detail.number,
          point3: Array.isArray(detail.point3) ? [...detail.point3] : null,
          label: detail.label,
          tractId: detail.tractId ?? null,
          confirmed: Boolean(detail.confirmed),
          classifiedDeficit: detail.classifiedDeficit ?? null,
          stage: detail.stage ?? ev.stage,
          timeSec: detail.timeSec ?? ev.timeSec,
        },
      ];
    } else if (ev.action === 'REMOVE_TAG' && detail.tagId) {
      cumulativeTags = cumulativeTags.filter((t) => t.id !== detail.tagId);
    }

    if (typeof detail.brainShiftMm === 'number' && Number.isFinite(detail.brainShiftMm)) {
      lastBrainShiftMm = detail.brainShiftMm;
    }
    if (typeof detail.mepPct === 'number' && Number.isFinite(detail.mepPct)) {
      lastMepPct = detail.mepPct;
    }
    if (typeof detail.amplitudeMa === 'number' && Number.isFinite(detail.amplitudeMa)) {
      lastAmplitudeMa = detail.amplitudeMa;
    }
    if (typeof detail.tool === 'string') {
      lastTool = detail.tool;
    } else if (ev.action === 'RESECT_VOXELS') {
      lastTool = 'aspirator';
    } else if (ev.action === 'PLACE_TAG' || ev.action === 'REMOVE_TAG') {
      lastTool = 'tag';
    } else if (ev.action === 'COMPLETE_STIMULATION') {
      lastTool = detail.mode === 'taniguchi_hf' ? 'monopolar' : 'bipolar';
    }

    const point3 = Array.isArray(detail.point3) ? [...detail.point3] : null;
    const isAd = Boolean(detail.afterdischargeTriggered) || ev.simState === 'AFTERDISCHARGE';
    const isSeizure = Boolean(detail.seizureTriggered) || ev.simState === 'SEIZURE';
    const isFalseNegative = Boolean(detail.falseNegative);

    return {
      index,
      timeSec: Number(ev.timeSec ?? 0),
      stage: ev.stage ?? 'CORTICAL_MAPPING',
      simState: ev.simState ?? 'IDLE',
      actionType: ev.action ?? 'UNKNOWN',
      summary: ev.summary ?? '',
      point3,
      tool: lastTool,
      amplitudeMa: lastAmplitudeMa,
      resectedVoxelIds: [...cumulativeResected],
      tags: cumulativeTags.map((t) => ({
        ...t,
        point3: Array.isArray(t.point3) ? [...t.point3] : null,
      })),
      brainShiftMm: lastBrainShiftMm,
      mepPct: lastMepPct,
      isAd,
      isSeizure,
      isFalseNegative,
    };
  });
}
