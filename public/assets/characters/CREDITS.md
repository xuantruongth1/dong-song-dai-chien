# Detailed fishing avatars

Male: **Sakurada Fumiriya**, pixiv Inc. / VRoid Project, CC0-1.0.

- Primary author reference: https://vroid.pixiv.help/hc/en-us/articles/360014788554-Sakurada-Fumiriya
- Source mirror: https://github.com/madjin/vrm-samples/blob/master/vroid/beta/Sakurada_Fumiriya.vrm

Female: **Sendagaya Shino**, pixiv Inc. / VRoid Project, CC0-1.0.

- Primary author reference: https://vroid.pixiv.help/hc/ja/articles/360013482714
- Source mirror: https://github.com/madjin/vrm-samples/blob/master/vroid/beta/Sendagaya_Shino.vrm

Both source VRM files embed `licenseName: CC0`, `allowedUserName: Everyone`, and `commercialUssageName: Allow`. Their visible mesh/skeleton conversions are included as `angler-male.glb` and `angler-female.glb`; no external workspace is required at runtime.

`angler-male.glb` and `angler-female.glb` were converted on 24/11/2026 by `tools/repack-avatars.mjs`. The conversion removes unused merged vertices, retains visible meshes and skeletons, keeps blink/joy/sorrow/mouth poses, and changes unlit materials to lit PBR for the river. Clothes/hair colors may be varied at runtime; the fishing hat, vest accessories and fishing poses are created for this project.

Repacking is optional: the game already includes the ready-to-run GLBs. To reproduce the conversion, download the two CC0 originals above, save copies as `fumiriya.vrm` and `shino.vrm` in a chosen directory, then run `node tools/repack-avatars.mjs <directory>`. The utility reads those originals without modifying them.

`reference-male.png` and `reference-female.png` are the unmodified embedded thumbnails extracted from those approved source models.
