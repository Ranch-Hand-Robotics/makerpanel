// Copyright (c) 2026 Ranch Hand Robotics, LLC.
// SPDX-License-Identifier: MIT

import { bounds, centeredOutline, hasRoomForOpening, validOutline } from './photo-fit-geometry.mjs';

const hp = 5.08, unit = 44.45, rail = 11;
const face = 3, back = 3, axial = 0.2, wall = 3, flange = 9;
const insert = 0.3, flangeOverlap = 1, railTrim = 2, boltInset = 12;
const screwPilotDepth = 6, screwPilotRadius = 1.25, screwRoof = 1.2;

export function planFit(outline, options) {
  if (!validOutline(outline)) throw new Error('The outline must be a single continuous shape without crossings.');
  const { widthHP, heightU, thickness, clearance, lip, lipThickness = 2, tilt = 0, above = false,
    bedWidth = 300, bedDepth = 300 } = options;
  if (!Number.isSafeInteger(widthHP) || widthHP < 1 || !(heightU >= 1) || !Number.isFinite(heightU * unit) ||
      !Number.isFinite(thickness) || thickness < 1 || !Number.isFinite(clearance) || clearance < 0.4 || clearance > 3 ||
      !Number.isFinite(lip) || lip < 0.5 || lip > 5 || !Number.isFinite(tilt) || tilt < 0 || tilt > 25 ||
      !Number.isFinite(lipThickness) || lipThickness < 1.2 || lipThickness > 3 || typeof above !== 'boolean') {
    throw new Error('Enter valid HP, U, object thickness, clearance, lip thickness (1.2–3 mm), upper lip and tilt values.');
  }
  const { minX, maxX, minY, maxY } = bounds(outline);
  const width = maxX - minX, height = maxY - minY;
  const shellWidth = width + 2 * (clearance + wall);
  const shellHeight = height + 2 * (clearance + wall);
  const radians = tilt * Math.PI / 180;
  const footDepth = shellHeight / Math.cos(radians);
  const mountingHeight = above ? Math.ceil(10 * Math.max(face,
    (thickness + axial + back) * Math.cos(radians) - (clearance + wall) * Math.sin(radians),
    3.8 + insert + Math.max(face, screwPilotDepth + screwRoof))) / 10 : face;
  const compact = above && shellWidth >= 2 * boltInset + flange + 2 * insert;
  const tabShift = compact ? Math.max(0, mountingHeight * Math.tan(radians) + screwPilotRadius + screwRoof
    - (wall / Math.cos(radians) - railTrim + flange / 2 - flangeOverlap)) : 0;
  const rawRearEnd = footDepth / 2 - railTrim + (compact ? flange - flangeOverlap : 0);
  const sideMounts = compact && (2 * rawRearEnd + tabShift - flange > 180 ||
    heightU * unit > bedDepth || 2 * rawRearEnd + tabShift > bedDepth);
  const endMounts = !compact && (shellWidth + flange - 2 * flangeOverlap > 180 ||
    widthHP * hp > bedWidth || shellWidth + 2 * (flange - flangeOverlap) > bedWidth);
  const requiredWidth = compact ? Math.max(2 * Math.max(shellWidth / 2 + insert + face,
    shellWidth / 2 - boltInset + flange / 2 + insert + rail),
  sideMounts ? shellWidth + 2 * (flange - flangeOverlap + insert + face) : 0)
    : shellWidth + 2 * (above ? flange + rail : flange - flangeOverlap + insert);
  const requiredHeight = Math.max(footDepth - 2 * railTrim + 2 * (rail + insert
    + (endMounts ? flange - flangeOverlap : 0)),
    compact ? footDepth - 2 * railTrim + 2 * (flange - flangeOverlap + insert + face + tabShift) : 0);
  const minHP = Math.ceil(requiredWidth / hp);
  const minU = Math.max(1, Math.ceil(2 * requiredHeight / unit) / 2);
  const frontZ = mountingHeight + shellHeight * Math.sin(radians) + lipThickness * Math.cos(radians);
  const backZ = above ? 0 : Math.min(-back, face - (thickness + axial + back) * Math.cos(radians));
  const sideFlange = (compact ? 0 : flange - flangeOverlap) + (sideMounts ? flange - flangeOverlap : 0);
  const rearEnd = rawRearEnd + (endMounts ? flange - flangeOverlap : 0);
  const size = { minHP, minU, width, height, shellWidth, shellHeight,
    retainerBounds: [-shellWidth / 2 - sideFlange, -rearEnd - tabShift, shellWidth / 2 + sideFlange, rearEnd],
    panelWidth: widthHP * hp, panelHeight: heightU * unit, depth: frontZ - backZ };
  if (widthHP < minHP || heightU < minU) {
    return { ...size, error: `Use at least ${minHP} HP and ${minU} U to keep the shell, screws and rails clear.` };
  }
  if (size.depth > 60) {
    return { ...size, error: 'The object, lip and retainer exceed MakerPanel’s 60 mm depth limit. Reduce object thickness or tilt.' };
  }
  if (!hasRoomForOpening(outline, Math.max(lip, wall) + 1)) {
    return { ...size, error: 'The upper lip or rear bearing would leave no usable opening. Check the outline and lip overlap.' };
  }
  return size;
}

export function planPrint(outline, configuration) {
  const { print_bed_width: bedWidth = 300, print_bed_depth: bedDepth = 300,
    splice_clearance: jointClearance = 0.15, rotation = 0, mirror_outline: mirror = false } = configuration;
  if (![bedWidth, bedDepth].every(value => Number.isFinite(value) && value >= 50 && value <= 1000) ||
      !Number.isFinite(jointClearance) || jointClearance < 0 || jointClearance > 0.35) {
    throw new Error('Use a print bed between 50 and 1000 mm per axis and dovetail clearance between 0 and 0.35 mm.');
  }
  const shape = centeredOutline(outline.map(([x, y]) => [x, -y]),
    mirror, rotation / 90);
  const fit = planFit(shape, {
    widthHP: configuration.horizontalPitch, heightU: configuration.verticalUnits,
    thickness: configuration.object_thickness, clearance: configuration.fit_clearance,
    lip: configuration.upper_lip, lipThickness: configuration.lip_thickness,
    tilt: configuration.tilt_angle, above: configuration.top_mount_only,
    bedWidth, bedDepth,
  });
  if (fit.error) throw new Error(fit.error);
  const grid = bounds => ({
    bounds,
    columns: bounds[2] - bounds[0] <= bedWidth ? 1 : Math.ceil((bounds[2] - bounds[0]) / (bedWidth - 4)),
    rows: bounds[3] - bounds[1] <= bedDepth ? 1 : Math.ceil((bounds[3] - bounds[1]) / (bedDepth - 4)),
  });
  return {
    bed: [bedWidth, bedDepth],
    makerpanel: grid([-fit.panelWidth / 2, -fit.panelHeight / 2, fit.panelWidth / 2, fit.panelHeight / 2]),
    bottom: grid(fit.retainerBounds),
  };
}

export function photoExportParts(parts, outline, configuration) {
  const plan = planPrint(outline, configuration);
  return parts.flatMap(part => {
    if (!['makerpanel', 'bottom'].includes(part.token)) return [part];
    const { columns, rows } = plan[part.token];
    if (columns === 1 && rows === 1) return [part];
    return Array.from({ length: columns }, (_, x) => Array.from({ length: rows }, (_, y) => ({
      ...part, token: `${part.token}_${x}x${y}`, optional: true, maxSize: plan.bed,
    }))).flat();
  });
}

export function scadSource(outline, options) {
  const plan = planFit(outline, options);
  if (plan.error) throw new Error(plan.error);
  const { widthHP, heightU, thickness, clearance, lip, lipThickness = 2, tilt = 0, above = false } = options;
  return `// MakerPanel Photo to panel: a standalone SVG-driven clamshell.
// Keep photo-fit-clamshell.scad, photo-fit-tiles.scad, traced-object.svg and makerpanel/ beside this file.
// Object thickness is a starting value: measure the device before printing.
/* [Customization] */
// Object thickness (mm)
object_thickness = ${thickness}; // [1:0.1:53.8]
// Upper lip overlap (mm)
upper_lip = ${lip}; // [0.5:0.1:5]
// Lip thickness (mm)
lip_thickness = ${lipThickness}; // [1.2:0.1:3]
// Fit clearance per side (mm)
fit_clearance = ${clearance}; // [0.4:0.1:3]
// Show traced object (debug only, excluded from STL)
show_object = false;
// Rotate clockwise
rotation = 0; // [0,90,180,270]
// Mirror left/right if the photo shows the back
mirror_outline = false;

/* [Print bed size] */
// Print bed width (mm)
print_bed_width = 300; // [50:1:1000]
// Print bed depth (mm)
print_bed_depth = 300; // [50:1:1000]
// Dovetail clearance per side (mm)
splice_clearance = 0.15; // [0:0.05:0.35]

/* [Customization] */
part = "assembly"; // [assembly,makerpanel,bottom]
// MakerPanel width in HP
horizontalPitch = ${widthHP}; // [1:1:200]
// MakerPanel height in U
verticalUnits = ${heightU}; // [1:0.5:20]
// Above MakerPanel only
top_mount_only = ${above};
// Tilt angle (degrees)
tilt_angle = ${tilt}; // [0:1:25]
// Exploded assembly gap (mm)
assembly_gap = 0; // [0:1:50]

/* [Hidden] */
module photo_hidden() {}
outline_width = ${plan.width};
outline_height = ${plan.height};
outline_file = "traced-object.svg";
outline_debug_only = false;
include <photo-fit-clamshell.scad>
include <photo-fit-tiles.scad>
`;
}
