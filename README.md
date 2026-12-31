# RoomMeter

[Open the analyzer](https://darkcorners.dev/room-meter/) · [Download the 24-second LCR sweep](https://darkcorners.dev/room-meter/RoomMeter-LCR.mkv)

Measure changes from room treatments using Android Chrome, a measurement microphone and a separate 5.1-capable player. This tool estimates first reflections and compares takes. It does not generate EQ, speaker distances or correction filters.

## First take

1. Open the site in Chrome. Try **Explore demo** to compare two simulated rooms with only one wall changed. Exit demo before setting up.
2. Enter dimensions in meters or use **Scan corners in AR** on a supported phone. The guided WebXR scan uses three floor points and manual height to build a rectangular floor plan. In Ceiling slopes, select each affected wall. Measure horizontal run from the wall to the start of flat ceiling, then vertical drop from full ceiling height to the top of the straight wall. Use the same units as the rest of the room. Slopes extend the length of a wall and meet at their intersection. A flat ceiling section is required. Under Compare, Reanalyze with current ceiling slopes can refit old measurements without altering the saved geometry. Check scale with a tape measure. Set all source and mic coordinates. For materials, choose a surface, sample a color from a still photo and label it manually. Similar colors can reuse that label. Color alone cannot determine absorption.
3. Plug in the Dayton iMM-6C. Load its individual calibration text (frequency in Hz, measured mic response in dB). The app subtracts the interpolated response, ignores sensitivity headers, and reports relative levels. Check the input device. Android may hide USB identification or processing details.
4. Play the downloaded file via Kodi to a receiver in multichannel mode. It contains four **bright white flashes**. Start low, avoid upmixing and keep room processing, playback volume, speaker delay and bass management fixed across takes. The file has 48 kHz lossless 5.1 audio. Surround and LFE channels are silent. Chirps and flashes start at 3, 9, 15, 21 s. Front L, C, R sweeps start at 4, 10, 16 s and run four seconds each.
5. Enable the mic, then start recording on the phone **before** starting the file. Keep the phone still and the tab visible. Finish after playback. If using the optional camera, center the screen in its view. A repeat baseline is the best noise check before moving a panel. Give each take a distinct name.
6. Compare each octave and inspect the predicted arrival on each speaker trace. Geometry is saved per take. Only compare identical coordinates. Use local project export before clearing browser data.

## Walkthrough scan (experimental)

Use Android Chrome with ARCore depth support. The site checks for WebXR CPU depth and a DOM overlay when starting a session. Color capture is optional. A device that supports AR may still lack either feature in its browser.

1. Turn on the lights, clear a walking path, and stand near the middle facing the screen wall. Select **Walkthrough scan**. Optionally enable color sampling. Tap **Start AR**, then **Set front** when looking straight toward the screen.
2. Move slowly from side to side, turning toward each wall and tilting toward the floor, flat ceiling and both seams of each slope. Move to another position to fill gaps. Watch your surroundings. The map is a top view. Teal dots show repeat observations in roughly 6 cm cells. Each surface has a 3 × 3 grid. Amber means an incomplete view, blue means viewed with little depth, teal means depth returned. These directions use a fixed guide box, independent of detected planes. A check indicates a fit, a tilde a retained fit. For a blank screen choose Front wall beside screen and mark a textured spot on the same wall. Walls are shown as you face them, while the floor and ceiling are top views with front at the top. Follow the direction cue toward the highlighted cell. Tap a surface to prioritize it and tap again for automatic guidance. A detected surface is an estimate, not a guarantee of complete coverage.
3. Optionally point the crosshair at each speaker or a physical target at mic height and tap **Mark**. A mark uses the current depth along the center ray. Check coordinates in review.
4. **Review** becomes available after repeated depth samples. Unresolved dimensions use the existing room values and are flagged for verification. The final fit rechecks orientation using one vote per 10 cm cube. If a fitted boundary cuts through the cloud, review can use the approximate 2nd or 98th percentile instead. Check flagged axes carefully. Drag the point cloud to inspect its fit. Editing width, depth or height scales the original cloud, active slopes and markers along that axis. The preview auto-fits, so check the displayed scale factors. Scaling cannot recover a missed area or repair tracking drift. Check the full dimensions, slope runs and drops, and speaker positions. Unmarked positions are scaled from your existing room. Undetected slopes from the current model are retained unless you disable them. If color is available, assign one material and choose **Match labeled colors** to reuse that label on similar swatches. Only **Apply room** updates the model. Saved measurements retain their original geometry.

The scanner uses axial depth and tracked camera transforms to accumulate up to 250,000 spatial cells in memory. It searches for perpendicular wall directions near the initial heading, fits opposite planes around the start point, then looks for sloping edges with spatial support along the wall. The acoustic model is a rectangular footprint with optional full-length sloped edges. Enable **Point cloud only** to bypass plane fitting. First enter room dimensions and mic coordinates. Start with the phone precisely at the mic, facing perpendicular to the screen wall. A position or angle error shifts the entire scan. Curtains, glass, dark surfaces, blank ceilings, incomplete coverage and drift can bias results. Use the other guided scans or manual measurements if tracking is unreliable.

No raw video or depth images are stored. Optional color uses a small temporary GPU sample and spatial cell colors. Applying with interior retention enabled includes up to 12,000 occupied cells (about 10 cm each) in local projects, takes and exports. Discarding drops the scan. The interior filter ignores isolated points and a margin of 18 cm near modeled boundaries. Three cells within 16 cm of a reflected ray, away from its endpoints, flag a possible obstruction. Fits omit flagged speaker paths from 2 kHz up. These are experimental thresholds. The model does not infer transmission, diffraction, materials or separate object echoes.

## Tape calibration

Tap a floor edge or vertical corner in the room view or scan review, or select **Calibrate with tape**. The highlighted segment is the one to measure. Enter meters, then tap a different edge or use the list to add another measurement in the same dialog. Check the preview and apply. In scan review, **Apply room** is still required to save.

- A single reference sets overall scale. A perpendicular floor edge sets an independent second scale. To check vertical scale, measure a corner up to its first seam (the lowest adjoining slope or ceiling).
- Turn off proportional scaling to leave unmeasured axes unchanged. Otherwise they use the least-squares scale across references. Each measured axis uses its own least-squares ratio. Repeated references that disagree by more than 2% and more than 3 cm on the shorter baseline require review.
- The scan preview, sloped edges, mic and speakers scale together about the front left floor corner. Existing takes keep their geometry. Input readings last only for this dialog. Saved dimensions are rounded to centimeters. Use long, unobstructed spans where possible. This handles different scale errors by axis, not wall skew or local tracking drift.

### Long scans

Three consistent live fits allow repeated points inside an observed plane to merge into 10 cm tiles with averaged coordinates. The perimeter stays at finer resolution. Each surface can compact while others are still missing. One-off observations age out after 96 depth samples. At capacity each new point replaces a weaker or older entry from a small candidate set. The counter shows current cells and cumulative entries freed by merging, expiry or replacement. Plane detection uses a bounded sample in a worker. Coverage tracks aim separately. Coverage is a heuristic for where to aim, not a measurement of geometric accuracy. A depth return may come from an object in front of the wall.

Run node test/stress.cjs to exercise the capacity limit, sample retention, partial-room pruning and late wall detection.

## Measuring sloped ceiling edges in AR

Use **Room → Ceiling slopes → Scan in AR** beside the relevant wall, even if its checkbox is off. Do this separately for each wall.

1. Mark the line where the wall meets the floor twice, at least 1.2 m apart. Spread the marks out on the same wall. Avoid furniture and skirting that sticks out.
2. Face the wall from beyond the slope. With both feet on the floor, aim at the lower seam (wall to slope) and the upper seam (slope to flat ceiling). Mark each. Stay at roughly the same distance between the marks.
3. Choose a second clear spot about a meter closer to or farther from that wall. Look where you are going while changing positions. Aim at both seams again. The seams must be straight and parallel to the wall, but you can aim at different points along them.
4. Check the estimates. Apply the run and drop, and optionally update ceiling height. This keeps speaker and mic heights fixed. Repeat the scan if readings vary. Compare can refit old recordings without rewriting them.

Only the first two marks use AR surface hits. Ceiling measurements project tracked viewing rays into a vertical section through the room. Their intersection estimates the upper seam without requiring a detected ceiling plane. AR drift and aim errors can affect both views. The reported lower seam discrepancy is a consistency check, not a guarantee of accuracy.

## Method and limits

A worker cross-correlates the four reference chirps to estimate relative clock rate, resamples and performs regularized FFT deconvolution. It aligns each speaker to the largest nearby broadband peak. A strong reflection, automatic gain, resampling, missing channels or receiver processing can bias this. Camera timing uses a transient 16 × 12 brightness sample and frame timestamps. The offset includes sound propagation, display, microphone and camera pipeline latencies. Frame rate limits precision.

The energy plot integrates 0.125 ms bins relative to the windowed direct energy. Smooth octave-scale filters cover 125 Hz through 8 kHz. Mirrored speaker positions predict arrival times at 343 m/s. The solver excludes unresolved paths and fits nonnegative coefficients for the six base surfaces and any enabled slope faces with modest ridge regularization. It shares a coefficient across selected speakers, scaled by inverse squared path length relative to direct sound. Model fit is the fraction of squared energy-bin values explained in the fitted windows. It is not statistical confidence. Differences below your measured repeatability are inconclusive. The estimated levels include directivity and scattering effects. They are not absorption coefficients. Furniture reflections, curved rooms, modes, overlapping paths and multiple bounces are outside this model.

The web app stores settings, calibration and summary traces locally. No server receives project content. Microphone audio is discarded after processing. Camera frames are never saved by the app. The system camera app may keep a still when using the optional photo picker.

## Development

Serve docs over HTTPS or localhost. No runtime packages or build step are required. Run node --test test/check.cjs test/walk.cjs with FFMPEG set to the FFmpeg executable to include the exact audio and video checks. Rebuilding the included test video with node make-sweep.cjs requires FFmpeg and @napi-rs/canvas. The two JSON examples are generated from test/sim.cjs with docs/dsp.js.


### Share a scan

In walkthrough review, **Share** sends a file through the device share sheet. **Full export** downloads the same JSON. Android can receive a .txt attachment containing JSON when file sharing rejects .json. The file contains the saved project, calibration and measured summaries along with the current draft under fullExport.scan. Opening an export restores the saved project. Apply first if you want draft edits to become the active geometry.

Applying also stores the last scan in IndexedDB for sharing under **Local project**. Only the most recent applied scan is retained separately from the compact geometry in each take. Existing projects cannot recover points that were discarded before version 1.35.0. Review the recipient carefully. The attachment contains detailed room geometry, optional point colors, equipment labels and measurement names, without camera frames or microphone recordings.

The cloud array contains all remaining spatial cells before final sampling and cropping, including single observations. Each row is [XR x mm, XR z mm, XR y mm, packed RGB or -1, hit count]. Pruned or merged cells cannot be recovered. reviewedMm contains the corrected review subset in room coordinates. The original fitted size, scale factors, reference pose, marks, coverage and pre-scan room are in the same file.

### AprilTag room measurements

Print docs/RoomMeter-tags.pdf on US Letter at actual size. Each page has two unique 36h11 markers with nominal 96 mm black edges. Measure both outer black dimensions with the page upright and enter width and height in millimeters. Keep this order even if the mounted tag is rotated. Both scan modes remember the last dimensions used in this browser. A link can prefill them with tagMm=width,height. Use the same printer settings throughout a scan. Keep the white borders intact. Use fixed, even lighting. Place markers flat on the assigned walls, away from glass and offsets. Place wall pairs at least 1 m apart horizontally. Floor and flat ceiling tags are optional. Use only accessible locations.

This mode uses the aligned WebXR camera texture and tracked poses without requesting a depth session. A browser worker detects tags. The projected diagonals and measured edge length recover metric centers. Two tags along a wall give a heading check, with initial facing as fallback. Opposing surfaces give width, depth and height independently. Pair disagreement above 15 cm blocks that axis. Repeat differences above 15 cm warn about drift. This flags tracking errors but does not perform loop closure or correct an existing point cloud. Marker pose and XR tracking errors can be correlated, so verify with tape. Apply saves the latest marker report in tagSurvey with the local project. Full exports include it. No camera frames are saved.

Vendored detection code in docs/vendor comes from js-aruco2 2.0.0 (MIT) and the AprilTag 36h11 dictionary (University of Michigan, BSD terms). See their source headers. To regenerate the vector PDF, install Playwright with Chrome available, then run node make-tags.cjs from the repository root.

### Ceiling slope tags

RoomMeter-slopes.pdf is independent of the original 12 tags. Print only the relevant pages (left, right, front, rear as you face the screen). Use actual size. Trim on the dashed lines. On each reachable slope put both pieces flat, directly in line up the incline. The HIGH top cut edge touches the ceiling seam and the LOW bottom cut edge touches the wall seam. Keep the square centers aligned across the incline. Avoid stagger along the wall. Use the guided slope scan instead for inaccessible seams or inclines shorter than 28 cm.

In Scan tags set front facing the screen. Scan the pair, then Review and Apply. No other tags are necessary. The run and drop are the horizontal and vertical components of the center separation extended by 60 mm at each end along the incline (adjusted for printed size). Angle is relative to horizontal. This assumes a flat slope of constant section along the entire wall. The markers measure one section only. A misplaced edge, a bent sheet or drift between the two sightings biases the result. Repeat measurements before relying on them.

### Single markers with tape constraints

Scan tags defaults to **Single markers + tape**. Use RoomMeter-planes.pdf or one ID from each applicable pair on the older sheets. Each tag must remain stationary, flat and flush with its named surface. The slope tag may be anywhere on the inclined plane. No seam placement or second marker required. For the most constraints use all safely accessible surfaces. A slope needs one horizontal reference (floor or flat ceiling) and one corresponding wall or its opposite. An unobserved translation axis is flagged in the report and does not enter that slope's cross-section.

Enter the three measured dimensions in decimal feet or meters. A link can prefill decimal feet with ?tapeFt=width,depth,height. The values are shown for review and take effect only on Apply. Start facing the front wall. Move the phone sideways 15–30 cm between views. Up to ten observations per ID are stored, requiring at least 12 cm and 7° separation from previously accepted viewpoints. Three are needed, five recommended. Clear a tag by tapping its counter.

The solver fits a metric rectangle to all observed corner rays for each marker, holding tracked camera poses fixed. A robust nonlinear least-squares fit jointly estimates a shared heading, room origin and each bevel's angle and offset from the corresponding wall/ceiling intersection. Dimensions, gravity and orthogonality are hard constraints. The projected intersections give run and drop. Measurements with inconsistent views or plane constraints are flagged. Fit residuals are diagnostic, not accuracy guarantees. No trajectory correction or point-cloud dewarping is performed. Applying stores the latest observed rays, camera origins, marker estimates and fit diagnostics in tagSurvey for export. No images are retained.

### Six-degree-of-freedom tracking in the depth walkthrough

Use **Walkthrough scan → 6-DOF drift correction with AprilTags**. RoomMeter-tracking.pdf has 32 distinct 36h11 tags, IDs 20–51, on 16 US Letter sheets. Print at actual size. Check the 96 mm black edge against a ruler. Cut at the dashed line. These extra IDs are free landmarks for walkthroughs. Scan tags uses IDs 0–19 for its labeled planes. The walkthrough can also use these original markers at the same physical size.

Keep each marker flat and fixed. Never repeat an ID. Use steady light. Spread markers across the room at different heights, one visible tag at a time is fine. Pause until each is checked. The walkthrough uses up to 1600 pixels on the long edge and accepts tags down to 24 pixels per side. Smaller or distant sightings receive lower weight. The surface survey requires 60 pixels per side. Return to at least two tags more than half a meter apart, leaving each out of sight for a few seconds between visits. Multiple circuits with overlaps help. Use the tape option to enter the full width, depth and height in decimal feet or prefill with ?tapeFt=width,depth,height. Start near the center facing the screen squarely. IDs 20–51 are always tracking-only. Place them on speakers, shelves, seat backs or any other stationary surface. They never supply wall, floor or ceiling measurements, even when flush against those surfaces. You can reuse the same set in different rooms. For tracking without labeled geometry tags, use Point cloud only and start at the modeled mic to keep the room editor dimensions, or let the normal depth scan estimate the enclosure.

For optional tape constraints, place labeled IDs 0–11 on their designated surfaces only. The solver checks the expected facing direction and rejects mismatches instead of reassigning the surface. For full alignment include a side wall, front or rear wall, and floor or ceiling. Slope tags 12–19 are measured in Scan tags and are never interpreted as box boundaries. Only labeled IDs 0–19 can match an existing tape survey. Disable survey alignment when moving the labels to a different room. No new printout is needed.

During Review a worker jointly fits a six-parameter correction trajectory to the XR poses and a six-parameter rigid pose for each tag. The objective uses robust perpendicular residuals from four observed rays per view to the metric corners of each printed rectangle. It also uses gravity, smooth relative motion, and soft boundary constraints on labeled wall, floor and ceiling tags in a box with fixed tape dimensions. The first correction is anchored. Up to 24 views per tag and 36 regular nodes plus up to eight pairs around abrupt camera jumps bound the work. Revisits create loop edges between poses. Two rounds of reciprocal nearest-neighbor depth matching refine overlapping submaps. Large corrections require three independent tag closures and supporting depth matches across the displacement. Between knots it interpolates translation and rotation vectors. Automatic absolute registration needs reliable tags on all three axes. A separate applied tape survey can also provide registration via matching unchanged markers. The review states whether registration succeeded. With inadequate support, correction falls back to the translation fit or the original cloud.

Review replays time-indexed XYZ samples before voxel merging, and corrects marks at their own timestamps. The live preview is provisional. Only geometry and tag observations are retained, with no camera frames. Full exports include the solver inputs, correction knots and residuals. Ray RMS is an in-sample fit diagnostic, not absolute accuracy. The fit cannot repair individual depth distortions, moving markers or older exports missing time-indexed observations.

### Printer-specific correction

The optional -x952 PDFs compensate for a standard 96 mm marker printing 95.2 mm wide and 96 mm high. Horizontal scale is multiplied by 96/95.2. Vertical scale stays unchanged. The files request actual size and single-sided printing and contain no blank backs. Verify one sheet before printing the set. In both scan modes enter the measured dimensions of the new output to avoid double correction. To regenerate after make-tags.cjs, run node compensate-tags.cjs with pdf-lib 1.17.1 installed.

### Offline replay

From v1.43, Full export and Share include pre-merge XYZ samples, frame times, camera transforms, projections and original marks under fullExport.scan.replay. The history thins whole frames to fit two million points or 2,000 frames. These files contain private room geometry and the camera path. No camera images are retained. On older scans the merged cloud lacks the timestamps required to replay depth.

Run node replay.cjs scan.json.gz corrected.ply to run the current solver and write geometry in XR local meters with height last. Use node replay.cjs scan.json.gz original.ply --raw for the same retained samples without correction. Omit the PLY path for diagnostics only. Existing files are protected. Replay omits colors, room cropping and manual edits. Open project restores the saved result.

### Diagnostic capture from v1.44

The browser and replay.cjs accept JSON, gzip JSON and gzip wrapped as base64 text for Android sharing. Share and Full export compress locally. Attachment size varies with duration, depth complexity and saved measurements. The files contain private geometry, motion and device paths.

Use the Mark selector to choose Anchor A through F. Aim at the exact same stationary feature on different passes and tap Mark each time. Offline replay reports the 3D separation before and after correction relative to the first mark. These independent checks do not pull the solution toward the marks.

Under fullExport.scan.replay, depth version 2 stores unfiltered 36 × 28 Float32 meter grids before projection instead of duplicating XYZ. The browser's CPU depth buffers are also sampled as native-resolution keyframes with a 5 MiB raw budget. Diagnostics include XR poses at callback rate, projection changes, interruptions, reference resets, optional DeviceMotion readings and decoded tag candidates with pixel corners in detector dimensions. No image is retained for undecodable tags. Detector frames contain no image bytes in the export. A reset restarts mapping and records a reset event for the new walk. All times use milliseconds. Depth read time is separate from the XR frame time. A missing hardware timestamp remains null. See the WebXR depth interface (https://immersive-web.github.io/depth-sensing/) and DeviceMotionEvent (https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent).
