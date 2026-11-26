# Nguồn và tài sản

- Cảnh sông, biển quà/nội quy có cọc, cần câu, cá, bến và camera: dựng bằng Three.js trong `public/scene.js` và `public/river-signs.js` cho dự án này.
- Nhân vật mới: Sakurada Fumiriya và Sendagaya Shino, pixiv Inc./VRoid Project, CC0-1.0. Bản GLB được chuyển từ các bản sao trên máy, giữ nguyên mẫu gốc. Xem nguồn, giấy phép và cách chuyển ở `public/assets/characters/CREDITS.md`.
- Bộ nhận sự kiện TikTok/TikFinity: trích các provider và chuẩn hóa từ [duycuf/tiktok-live-kit](https://github.com/duycuf/tiktok-live-kit), commit `b9f70e2`, giấy phép MIT được giữ tại `vendor/tiktok-live-kit/LICENSE`. Bản chuẩn hóa trong game đã chỉnh để giá quà thiếu giữ là chưa biết thay vì đoán 1 xu. Không thay đổi bản repo đã tải để kiểm tra.
- Icon quà: snapshot 96 quà MT đã đối chiếu, đi kèm tại `resources/gifts/`. Catalog và 192 file PNG/WebP có sẵn trong repository; xem `resources/gifts/README.md` để biết nguồn đối chiếu và quyền hình ảnh. Tên, xu và ID giữ nguyên; không coi việc công khai source là chuyển quyền sở hữu hình ảnh TikTok.
- Three.js, ws, tiktok-live-connector, msedge-tts: dùng theo giấy phép của từng gói, danh sách phiên bản khóa trong `pnpm-lock.yaml`.
- Ảnh `concept-approved.png`: bản concept do imagegen tạo theo ý tưởng đã được người dùng duyệt; không dùng thay cảnh 3D đang chơi.

- Giao diện điều khiển dùng bộ màu xanh/trắng và font Noto Sans của template Mai Trường. Font đi kèm giấy phép OFL tại `public/assets/fonts/OFL.txt`.
- Kết nối trực tiếp và phân loại lỗi kế thừa cơ chế DirectLive của Mai Trường V2. Mã runtime cần thiết được tích hợp trong `src/`; không cần dự án khác để chạy hoặc build. Không mang cấu hình kích hoạt, khóa API hoặc dữ liệu riêng của tool khác vào gói.

- Hai tài nguyên cây/đá và đáy sông phiên bản 25/11 được tạo bằng imagegen tích hợp cho dự án. Xem `ASSET-PROMPTS-2026-11-25.md`; chúng là texture/sprite trong cảnh, không thay thế game bằng một ảnh concept.

- Hai biển gỗ hướng dẫn/quà dùng pass tiền cảnh Three.js riêng để giữ chữ đọc được khi camera đổi góc; biển vào bến nằm trong thế giới 3D. Các ghế TOP là bục/ghế nhỏ, không có mái chòi lớn.
- Dependency build được khóa trong `package.json` và `pnpm-lock.yaml`: Electron, electron-builder, esbuild, javascript-obfuscator, bytenode, @electron/asar và @electron/fuses. Các giấy phép dependency được giữ trong package của nhà phát hành; bộ cài kèm `CREDITS.txt`.
