---
title: Photo to panel troubleshooting
description: How calibrated photo tracing works, how to take a usable photo, and how to fix marker and outline problems.
---
<!--
Copyright (c) 2026 Ranch Hand Robotics, LLC.
SPDX-License-Identifier: MIT
-->


# Photo to panel: troubleshooting

[Back to Photo to panel](photo-fit.md)

## How it works

1. **The printed target provides scale.** Its ArUco markers have known positions
   in millimeters. Their IDs and geometry identify the paper, orientation and
   sheet layout automatically. Stage 1 only controls printing a new target;
   its settings do not need to match an existing target in your photo.
2. **Markers correct perspective.** The tool uses their corners to create a
   top-down view of the target plane. At least six matching markers are required,
   including one near each corner. An object-only photo cannot be measured.
3. **Contrast defines the outline.** Foreground and Threshold separate the
   silhouette from its background. You can select the object and edit its outline
   before checking the measured width and height.
4. **The outline becomes an SVG cavity.** The customizer loads it into the
   standalone photo-fit clamshell. Set Object thickness and Upper lip overlap yourself;
   a single photo cannot measure depth or capture every protrusion.

The retaining lip defaults to **2 mm thickness**, with a rounded inside top edge.
Increase **Lip thickness** toward 3 mm for a stronger lip, or reduce it to a
minimum of 1.2 mm after checking the load and print quality. Rounding is limited
automatically to preserve at least 0.8 mm at the inside edge and half the overlap.
The flat contact ledge underneath still uses **Upper lip overlap**.

Photos and rendering stay on your device. The original photograph is not included
in downloads or sharing bundles. Keep the tool tab open while reading this page:
an uploaded photo and its edits are not saved across page reloads.

## Taking a usable photo

- Print at **100% / Actual size**, not Fit to page. Check the target's 100 mm bars
  in both directions; correct printing if either differs by more than 0.5 mm.
- Keep the target flat. For tiled targets, align the corner ticks and tape the
  sheets underneath without gaps or raised seams.
- Include the whole target in focus, with marker borders unobstructed. Move closer
  if markers are too small, but do not crop them.
- Shoot straight down in diffuse light. Avoid glare, motion blur, strong shadows
  and ultra-wide lenses.
- Use a dark object or filled silhouette on white paper. For a light object,
  place a matte dark insert inside the marker area and select **Light on dark**.
  Do not cover the markers.
- **Trace at marker height.** Perspective correction applies to the paper plane,
  not raised edges. For thick or tapered objects, use a filled, flat tracing of
  the widest body footprint. Measure depth separately for Object thickness.

## Marker problems

### No markers or too few usable markers

Check that the photo includes the printed target, not just the object. Keep at
least six markers visible, including one near each corner. Retake the photo with
sharp, complete marker borders and no glare.

**Threshold affects the object trace, not marker detection.** Moving it cannot
recover missing markers.

### The target cannot be identified, or more than one layout fits

Include one complete MakerPanel target with at least six markers, including one
near each corner. The tool checks both marker IDs and their geometric agreement
across supported Letter/A4 layouts; it will not guess if multiple layouts fit.
Repeated markers from multiple targets cannot be used together. Existing targets
printed by this tool do not need to be reprinted for automatic detection.

### Marker check failed, or approximate-calibration warning

The check measures marker agreement, not whether the camera was overhead. Each
marker is checked against a perspective correction calculated from the others;
the largest held-out marker error is reported.

| Reported error | What happens |
| --- | --- |
| Up to 1.2 mm | Tracing is allowed without a calibration warning. |
| Above 1.2 mm, up to 5 mm | Tracing is allowed with an approximate-calibration warning. |
| Above 5 mm, or invalid geometry | Calibration is blocked; correct the target or retake the photo. |

Check paper flatness, print scale, sharp marker edges and lens distortion. For
tiled targets, also check sheet alignment. Even a single-sheet overhead photo
can have these problems.

These values check the **target**, not the accuracy of the object's dimensions.
Always compare the traced width and height with a ruler or calipers, especially
after a warning.

## Outline problems

### The wrong object is selected, or the outline is noisy

1. Choose **Dark on light** or **Light on dark** to match the photo.
2. Adjust **Threshold** until the silhouette separates from its background.
3. If a lighter shadow joins a dark object, try **Reduce shadows**. It separates
   three brightness groups: object, intermediate shadow, and background. It also
   works with inverted tones for **Light on dark**. Leave it off if it removes
   lighter parts of the object; brightness alone cannot distinguish every shadow.
4. Click inside the intended object in the tracing preview.
5. Choose **Simplify outline** to remove unnecessary points without retracing the
   photo. Check useful notches and corners afterward; choose **Undo outline change**
   if it removes a detail you need.
6. Drag the blue handles to correct individual edges. Select a handle and choose
   **Delete point**, or choose **Add point** and click the desired position. New
   points are inserted into the nearest edge, including the closing edge.
   **Undo outline change** restores up to 50 previous outline states, including
   manual edits, simplification and retracing.

For keyboard editing, focus the preview and use **Tab** to reach a handle.
Arrow keys move it by 0.25 mm; hold **Shift** for 2 mm steps.
**Delete** or **Backspace** removes the focused point; **Insert** adds a point at
the midpoint of the following edge. An outline must keep at least three points.
Select **Add point** again to cancel adding, or press **Escape** in the editor.
Changing Threshold, Foreground, or Reduce shadows retraces the object, so make
manual corrections afterward. **Reset to automatic trace** clears the object
selection and retraces with the current controls. Undo restores the outline,
not the tracing controls.

If a shadow is as dark as the object, manually correct the outline or improve
lighting and contrast. Shadow suppression cannot recover an indistinguishable
edge. A crossed outline cannot be confirmed until corrected.

### The outline looks right but its dimensions are wrong

Check print scale and the detected target layout. If the photographed edge is
above the markers, use a flat silhouette instead: perspective correction cannot
remove that height error. Do not rely on the marker score alone.

Compare both dimensions with the real object, correct the outline or retake the
photo, then check the confirmation box to enable stage 3. Editing the outline
clears that confirmation.

## File and printing problems

### Printing and joining oversized parts

In the customizer, expand **Print bed size** and enter the usable bed width and
depth in millimeters (50 to 1000 mm per axis). Both default to **300 mm**.
The panel and rear retainer are checked separately: a part that fits stays whole;
an oversized part is divided into tiles, allowing room for the dovetail tongues.
The assembly preview shows the parts in their assembled positions.

Retainer edges with more than 180 mm between their corner screws gain
intermediate screw pairs. Split parts gain matching screws on both sides of
the panel and retainer seams, with centers 12 mm from an isolated seam to clear
the dovetails. Nearby seams share screws only where the pads clear both joints.
These are clamshell fasteners, not extra rail-mount holes. Above-only mounts keep
their blind pilots, closed tops and underside screw-head recesses.
Extra pads can require more HP or U; follow the customizer's sizing message
so the bosses and rear retainer remain clear of the rails. Print the updated
shell and retainer together, and choose screw lengths that cannot break through
the blind roofs.

**Download your design** saves a ZIP containing `photo-fit.scad` with your current customizer settings
already set, `traced-object.svg`, and the SCAD dependencies. Extract the whole
ZIP before opening `photo-fit.scad` in desktop OpenSCAD; keep the accompanying
files and `makerpanel` folder together. To export an STL, set `part` to `makerpanel`
or `bottom`, render, then export. For oversized parts, set `part` in the SCAD
source to each nonempty tile, such as `makerpanel_0x0` or `bottom_0x1`, and export
each separately. Tile indices are zero-based X/Y positions. Each STL retains
its assembly coordinates; center and place it on the bed in your slicer.

You can edit the traced SVG in a vector
editor, preserving its millimeter canvas size. If changing the overall outline
dimensions, also update `outline_width`/`outline_height`
dimensions in the SCAD source and recheck fit. The original photograph is never
included. Attach this same ZIP when sharing your design.
The geometry belongs to the Photo to panel feature: `photo-fit-clamshell.scad`
and `photo-fit-tiles.scad` use the shared MakerPanel libraries, not a gallery
example or monitor preset.

The joints reuse the MakerStack control box's integral sliding dovetails, not
separate butterfly keys. Slide neighboring tiles together parallel to the model's
Z axis; do not force a wide dovetail head sideways through its narrower neck.
Per-side **Dovetail clearance** defaults to **0.15 mm** and can be adjusted from
0 to 0.35 mm. Inspect thin sections and test the fit before printing a full set.
These prototype joints do not prevent Z-axis sliding; qualify an adhesive or
other retention method suitable for the load. Do not rely on the joints alone
to support heavy equipment.

### The photo will not open

Use **PNG or JPG**. HEIC is not supported; export or convert it first.
If a PNG or JPG still fails, save a fresh copy and try again.
On mobile, **Take a photo** is available when supported; choosing a file also works.

### "This app doesn't support print preview"

Open the tool in a standalone browser such as Edge, Chrome or Firefox rather than
an embedded editor browser. Print the target at Actual size and verify its bars
before taking the photo.
