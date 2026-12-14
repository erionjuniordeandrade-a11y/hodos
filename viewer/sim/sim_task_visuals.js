import { motorPart } from './sim_dulip_responses.js';

// Original line drawings for the simulator's association and naming prompts.
// All items use the same scale, contrast and accessible naming convention.
const drawings = {
  Pyramid: 'M3 38 25 6 45 35 31 42 3 38M25 6 31 42M10 29 29 32 39 28M16 20 27 22 33 19',
  'Palm tree': 'M17 43Q26 32 24 16L27 16Q31 32 23 43M9 43H35M25 16Q15 7 3 21Q9 7 25 12Q31 2 43 8Q31 8 25 16Q40 10 45 23Q34 16 25 16Q16 16 11 29Q10 19 25 16M25 16Q33 18 36 29',
  'Pine tree': 'M24 3 12 19H18L8 29H15L5 39H43L33 29H40L30 19H36ZM21 39V45H27V39',
  Spectacles: 'M4 23Q13 17 21 23V28A8.5 8.5 0 0 1 4 28ZM27 23Q35 17 44 23V28A8.5 8.5 0 0 1 27 28ZM21 25Q24 22 27 25M4 23 10 10 14 12M44 23 38 10 34 12',
  Eye: 'M3 24Q24 0 45 24Q24 48 3 24ZM33 24A9 9 0 1 0 15 24A9 9 0 1 0 33 24M27 24A3 3 0 1 0 21 24A3 3 0 1 0 27 24',
  Ear: 'M11 19C11 -1 41 0 37 20C36 27 28 29 27 37C25 47 12 45 14 34M17 17C20 6 35 11 30 21L24 26M17 19Q27 23 20 30',
  Igloo: 'M3 37C3 -2 45 1 45 37H32V30A8 8 0 0 0 16 30V37ZM7 22H41M14 14H34M4 30H16M32 30H44M24 14V21M12 22V30M36 22V30M21 37V31A3 3 0 0 1 27 31V37Z',
  Snow: 'M24 3V45M6 14 42 34M6 34 42 14M18 8 24 14 30 8M18 40 24 34 30 40M7 21 15 19 13 11M41 21 33 19 35 11M7 27 15 29 13 37M41 27 33 29 35 37',
  Cactus: 'M19 44V31H12Q5 31 5 23V15A4 4 0 0 1 13 15V23H19V9A5 5 0 0 1 29 9V27H35V19A4 4 0 0 1 43 19V27Q43 35 35 35H29V44ZM13 44H35',
  Saddle: 'M6 11Q23 24 36 12L42 16Q38 29 24 25Q21 42 10 35L12 23L5 19ZM13 16 16 8H10M26 26 28 38M24 42Q28 30 33 42Z',
  Horse: 'M11 44Q25 38 23 26L10 32Q4 33 4 26L15 12 16 4 22 10 28 4 29 11Q43 17 42 43ZM19 18H20M9 27H10M29 12Q27 26 36 36M34 16 42 22M34 22 43 29',
  Goat: 'M16 14Q6 8 8 3Q18 6 21 13M32 14Q42 8 40 3Q30 6 27 13M14 15Q24 8 34 15L31 30 27 36H21L17 30ZM14 16 3 15Q7 23 15 22M34 16 45 15Q41 23 33 22M18 21H20M28 21H30M21 30H27M21 36 24 45 27 36',
  Envelope: 'M4 10H44V38H4ZM4 10 24 26 44 10M5 37 19 22M43 37 29 22',
  Stove: 'M6 10H42V42H6ZM6 19H42M11 24H37V37H11ZM12 15H14M22 15H24M32 15H34M11 6H20M28 6H37',
  Mailbox: 'M4 30V18A7 7 0 0 1 18 18V30ZM11 11H36Q44 11 44 20V30H18M24 30V45M29 30V45M29 23V4H39V10H29M8 20H14',
  Windmill: 'M14 44 19 25M34 44 29 25M10 44H38M24 21 8 11 14 5 24 21 35 5 41 11 24 21 40 30 34 36 24 21 12 35 6 29ZM21 44V36H27V44',
  Tulip: 'M24 43V26M24 43Q8 42 5 28Q22 32 24 43Q40 41 43 27Q28 31 24 43M11 5 19 12 24 3 29 12 37 5Q38 26 24 26Q10 26 11 5Z',
  Penguin: 'M12 20C12 -1 36 -1 36 20L42 32 35 29Q34 42 24 42Q14 42 13 29L6 32ZM16 37Q14 16 24 19Q34 16 32 37M18 12H19M29 12H30M20 15 24 18 28 15ZM11 44 19 41M37 44 29 41',
  Ice: 'M5 14 24 5 43 13 42 34 24 43 6 35ZM5 14 24 23 43 13M24 23V43M10 22 17 25M30 27 37 23',
  Acorn: 'M10 20Q10 10 24 10Q38 10 38 20Q24 24 10 20ZM13 22Q13 37 24 43Q35 37 35 22M24 10Q24 3 31 4M16 13 23 21M25 11 32 20M31 13 23 21M23 11 16 19',
  Shark: 'M4 17 12 23Q17 18 21 18L22 8 30 17Q40 18 46 27L36 26 41 31Q32 34 25 32L21 39 18 31 12 28 4 34 7 25ZM36 22H37M29 22 28 28M25 22 24 28',
  Squirrel: 'M29 30C2 24 37 3 14 4C-4 5 1 43 22 41H40L32 36Q31 29 42 27L36 23 44 20 37 12 31 8 30 14Q22 21 29 30M35 17H36M12 12Q6 18 14 29M28 36Q19 30 18 40',
  Bridge: 'M3 37H45M4 27H44M10 38V7M38 38V7M3 19 10 9Q24 35 38 9L45 19M16 18V27M24 22V27M32 18V27',
  Anchor: 'M29 10A5 5 0 1 0 19 10A5 5 0 1 0 29 10M24 15V43M13 20H35M5 28Q9 40 24 43Q39 40 43 28M5 35V28L12 31M36 31 43 28V35',
  Violin: 'M16 21Q12 12 21 11L26 14 38 3 43 8 31 19Q36 29 27 29Q20 25 22 33Q23 44 12 43Q1 41 5 30Q7 25 13 26Q20 27 16 21ZM14 34 40 6M10 30 18 38',
};

function svg(tag, props) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  return node;
}

export function taskPicture(name) {
  const picture = svg('svg', {
    viewBox: '0 0 48 48', width: 44, height: 44, role: 'img', 'aria-label': name,
    fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': 2,
  });
  picture.append(svg('path', { d: drawings[name === 'Palm' ? 'Palm tree' : name] }));
  return picture;
}

export function movementCue(trial, side, result) {
  const dual = trial.taskId === 'double_task';
  const interrupted = result?.deficitType;
  const motion = interrupted === 'motor_arrest' ? 'still'
    : dual && interrupted === 'neglect_shift' ? 'dropped'
    : interrupted === 'mep_twitch' && result.mepReadout?.mepTriggered ? 'jerk' : 'moving';
  const part = motion === 'jerk' ? motorPart(result.mepReadout) : 'arm';
  const group = document.createElement('div');
  group.className = 'stim-limb';
  group.dataset.motion = motion;
  const view = svg('svg', {
    width: 140, height: 70, viewBox: '0 0 140 70', 'aria-hidden': 'true',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  const joint = svg('g', { class: 'stim-joint' });
  // Side view with the near joint at (32,36) and the wrist at (84,36).
  if (part === 'face') {
    joint.append(svg('path', { d: 'M48 16Q70 0 92 16L89 43Q70 72 51 43ZM56 25H64M76 25H84M70 28 67 37 71 38M60 45Q69 48 80 42' }));
  } else if (part === 'leg') {
    joint.append(svg('path', { d: 'M8 28Q36 20 62 26Q78 31 100 30L104 13Q112 10 117 21L113 41Q110 47 99 42L64 46Q55 48 46 43L8 45' }));
  } else {
    view.append(svg('path', { d: 'M10 4 22 36Q24 45 34 45M30 4 37 25', stroke: 'var(--color-muted)' }));
    joint.append(svg('path', { d: 'M32 26C49 22 64 29 85 30L86 42Q63 40 47 45Q28 50 24 39Q21 31 32 26Z', fill: 'var(--color-paper-2)' }));
    const hand = svg('g', { class: 'stim-hand' });
    const fill = 'var(--color-paper-2)';
    hand.append(svg('path', { d: 'M85 30 98 27 106 31 126 31Q130 32 127 35L123 36Q125 40 120 40Q120 44 114 44L110 47 99 47 85 42ZM123 36H106M120 40H106M114 44H105', fill }));
    hand.append(svg('path', { class: 'stim-thumb', d: 'M91 29 100 24 115 21Q120 22 116 26L103 31', fill }));
    joint.append(hand);
  }
  view.append(joint);
  const note = document.createElement('span');
  note.textContent = side + ' ' + part + ' · ' + ({ moving: 'steady', still: 'stopped', dropped: 'lowered', jerk: 'brief jerk' })[motion];
  group.append(view, note);
  if (dual) group.append(taskPicture(trial.target));
  return group;
}

export function updateMovement(container, trial, phase, onset = 0) {
  const limb = container.querySelector('.stim-limb');
  if (!limb) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = limb.dataset.motion;
  const cue = trial.pattern || trial.motorCue;
  const tapping = /tapping/.test(cue);
  const wristOnly = /wrist/.test(cue);
  const wave = reduced ? 0 : Math.sin((motion === 'still' ? onset : phase) * 2 * Math.PI);
  const elapsed = (phase - onset) * 60 / (trial.cadenceBpm || 84);
  const pulse = reduced ? 1 : elapsed >= 0 && elapsed < 0.25 ? Math.sin(elapsed * 4 * Math.PI) : 0;
  const angle = motion === 'dropped' ? 12 : motion === 'jerk' ? -12 * pulse
    : wristOnly || tapping ? 0 : 10 * wave;
  limb.querySelector('.stim-joint').setAttribute('transform', 'rotate(' + angle + ' 32 36)');
  const wrist = limb.querySelector('.stim-hand');
  if (!wrist) return;
  const voluntary = motion === 'moving' || motion === 'still';
  const flexion = !voluntary || tapping ? 0 : (wristOnly ? 24 : 8) * wave;
  wrist.setAttribute('transform', 'rotate(' + flexion + ' 84 36)');
  if (tapping && voluntary) {
    wrist.querySelector('.stim-thumb').setAttribute('transform', 'rotate(' + (17 * wave - 5) + ' 93 29)');
  }
}
