# Dòng Sông Đại Chiến

Game câu cá tương tác TikTok LIVE trên dòng sông 3D. Bản **0.4.1**, cập nhật giao diện ngày **26/11/2026**, có cần thủ hoạt ảnh, đàn cá dưới nước, camera tự dẫn cảnh, ghế đặc biệt TOP 1–3 và phòng điều khiển xanh–trắng Mai Trường.

## Dùng bản Windows EXE

Tải bộ cài **Dong-Song-Dai-Chien-Setup-0.4.1.exe** trong mục **Releases** của repository. Bản EXE dành cho Windows x64, đóng gói sẵn server, Electron, model, 96 icon quà và âm thanh MC chung; không cần cài Node.js hay TikFinity để dùng kết nối trực tiếp.

1. Cài và mở **Dòng Sông Đại Chiến** từ Desktop.
2. Dùng **Phòng kiểm thử → Mở phòng kiểm thử** để thử quà, tim, camera, cá nhỏ/lớn/khủng và gãy/sửa cần bằng dữ liệu giả.
3. Tại **Tổng quan & kết nối**, nhập `@username` hoặc link phòng TikTok đang LIVE và chọn **Kết nối LIVE**. App chuyển khỏi DEMO và dùng dữ liệu thật.
4. Bấm **Mở overlay** hoặc **Ctrl+L** để mở cửa sổ game. **Ctrl+1** trở về điều khiển.
5. OBS: menu **Dòng Sông → Sao chép link OBS**, tạo Browser Source **1080 × 1920**, bật âm thanh nguồn để nghe MC.

Cổng mặc định là 3969. Nếu cổng bận, app chọn cổng trống; luôn dùng link OBS mà app vừa sao chép. Thiết lập và dữ liệu desktop lưu tại `%APPDATA%/DongSongDaiChien/`. Đóng phòng điều khiển sẽ dừng server và cửa sổ game.

## Chạy mã nguồn

Repository chứa đủ tài nguyên chạy game, không cần checkout dự án khác hoặc thư viện nằm ngoài thư mục này.

Yêu cầu **Node.js 22+** và **pnpm 11**; đã kiểm thử trên Windows với Node.js 24.15.0 và pnpm 11.25.0. Một số dependency gián tiếp đã khóa yêu cầu Node.js 22+.

```powershell
pnpm install --frozen-lockfile
pnpm start
```

Mở điều khiển tại `http://127.0.0.1:3969/control`, game tại `http://127.0.0.1:3969/`. Hoặc chạy `run.bat` trên Windows sau khi cài dependency. Dữ liệu khi chạy bằng Node lưu trong `data/`.

Có thể đổi `PORT` và `KIT_DATA_DIR` trước khi chạy server; ví dụ PowerShell:

```powershell
$env:PORT = '3970'
$env:KIT_DATA_DIR = '.local-data'
pnpm start
```

### Chạy desktop từ nguồn

Lệnh cài đặt chuẩn cho phép build script của đúng hai gói **electron** và **esbuild**, được khai báo trong `pnpm-workspace.yaml` theo [cấu hình pnpm](https://pnpm.io/settings/build#allowbuilds). Sau đó chạy:

```powershell
pnpm desktop
```

Binary được tải từ nguồn phát hành Electron. Nếu chủ động cài với `--ignore-scripts`, chạy `node node_modules/electron/install.js` trước khi mở desktop; các script dependency khác không cần được cho phép thêm.

### Build và kiểm tra

Các lệnh build chỉ tạo gói tại máy, không push, upload hoặc sửa kênh cập nhật:

```powershell
pnpm check
pnpm test
pnpm build:desktop
```

Build bộ cài Windows được kiểm thử trên Windows x64. `build:desktop` là bản phát triển/chủ tool. Khi phân phối EXE, dùng pipeline bảo vệ và đọc báo cáo kiểm tra gói tương ứng:

```powershell
pnpm build:protected
pnpm verify:protected
```

Output bản bảo vệ: `release/0.4.1-protected/Dong-Song-Dai-Chien-Setup-0.4.1.exe`. Bản phát triển ở `release/0.4.1/`; không dùng lẫn hai báo cáo checksum.

Pipeline bảo vệ dùng bundle/minify/làm rối JavaScript, bytecode backend/desktop, ASAR, kiểm tra toàn vẹn và Electron fuses phù hợp. Đây không phải mã hóa tuyệt đối hoặc bảo đảm không thể dịch ngược. Mã nguồn công khai và EXE đã bảo vệ là hai artifact riêng.

## Phòng kiểm thử

Chọn **Phòng kiểm thử → Mở phòng kiểm thử**. Nguồn LIVE được ngắt, tự chạy tắt để chủ động thử từng thao tác. DEMO có bộ người chơi, thành tích, mồi và cấp cần riêng.

- Chọn cần thủ; thử một trong **96 quà MT**, số lượng, mồi và điểm nâng cần.
- Thử +100/+1.000 tim, cá nhỏ/lớn/khủng, **KÉO/HỤT**, tìm người và giữ camera.
- Thử người mới đi vào bờ, nâng trang phục, gãy cần và tự sửa miễn phí.
- Mục **MC tự động** cho nghe thử Nam Minh/Hoài My, giữ tốc độ và âm lượng đã chọn. Preview tắt tiếng; mở cửa sổ LIVE để nghe.

Dừng phòng thử hoặc bấm kết nối kênh thật trước khi lên sóng. Các nút quà/tim giả không tác động dữ liệu LIVE.

## Người xem chơi như thế nào?

| Tương tác | Tác dụng |
| --- | --- |
| `câu` / `cau` | Vào bến miễn phí, nhận cần Gỗ, tự câu ở các lượt tiếp theo |
| `kéo` / `keo` | Trợ lực trong màn cá lớn đang được quay |
| `hụt` / `hut` | Tạo sóng phá màn kéo cá đang được quay |
| `tìm tôi` / `tim toi` | Camera ghé thăm khi rảnh; có giãn lệnh |
| `câu nhanh` / `nhanh` | Thiên về cá nhỏ, nhịp nhanh để đua số cá/cân nặng |
| `săn to` / `săn cá lớn` | Thiên về cá lớn, chờ lâu hơn |
| `cân bằng` | Trở về nhịp câu mặc định |
| `giỏ cá` | Thông báo thành tích cá của mình |
| Thả tim | Góp trợ lực chung trong 60 giây và tích điểm hoạt động cá nhân |
| Tặng quà | Nhận mồi theo từng đơn vị quà và tích điểm nâng cần |

Mỗi tài khoản có một phiếu KÉO hoặc HỤT trong một màn kéo. Cơ hội có giới hạn, cá vẫn có thể thoát. Cá nhỏ/vừa báo tên người, loài và kg, không kéo camera zoom; một số cá lớn/khủng được chọn ngẫu nhiên để quay cận.

### Cần, trang phục và mồi

Sáu cấp cần: **Gỗ → Trúc → Sắt → Carbon → Hoàng Kim → Long Vương**, mốc tổng điểm 0 / 10 / 50 / 200 / 800 / 2.500. Đổi cấp cần cũng đổi trang phục/phụ kiện và màu sáng đầu cần.

- 1 xu quà = 1 điểm nâng cần. Xu quà được ghi riêng cho bảng ủng hộ.
- 20 tim cá nhân = 1 điểm hoạt động, tối đa 10 điểm/phút; câu thành công nhận thêm 1/2/3/5 điểm theo nhóm cá.
- Cần/mồi tốt tăng khả năng gặp nhóm cá lớn và giảm thời gian chờ/kéo. Phần trợ lực cá lớn vẫn có ít nhất 5 giây.

| Giá một đơn vị quà | Mồi cho mỗi đơn vị |
| --- | --- |
| 1–9 xu | 1 phần Mồi thường |
| 10–99 xu | 1 phần Mồi thơm |
| 100–999 xu | 1 phần Mồi cao cấp |
| Từ 1.000 xu | 1 phần Mồi Long Vương |

Combo 100 hoa hồng là 100 phần mồi thường, không biến thành mồi cao cấp. Mỗi lượt dùng một phần mồi tốt nhất đang có; hết mồi tặng vẫn câu được bằng mồi miễn phí. Cấp cần/mồi được chốt khi bắt đầu lượt cá cắn.

Kéo hụt có rủi ro gãy cần; tự sửa miễn phí mặc định 12 giây, giữ cấp cần và tồn kho. Chủ phòng chỉnh được rủi ro, thời gian sửa, trợ lực và nhịp câu.

### Dòng sông và camera

TOP cân nặng có **một ghế đặc biệt trên bục nhỏ giữa dòng** cho mỗi hạng 1–3, khác màu vàng/bạc/đồng, nhận +8 / +5 / +3 điểm phần trăm cơ hội kéo lên. Cơ hội cuối cùng không vượt 95%.

Camera luân phiên toàn cảnh, ven bờ, khúc cong, mặt nước, ghế TOP và biển vào bến; màn cá lớn có các góc theo khác nhau. Người mới, đổi TOP và phòng đạt tim có giãn thời gian, không cắt ngang màn kéo hoặc yêu cầu tìm người đang được phục vụ.

Biển vào bến là vật thể trong thế giới 3D. **Hai biển gỗ cách chơi và quà ở tiền cảnh dùng một pass hiển thị riêng** để luôn đọc được khi camera đổi góc; chúng không phải hai vị trí bất động trong thế giới mà camera luôn nhìn thấy. Biển không lặp dọc hàng ghế hoặc che cần thủ. Mặc định quảng bá Hoa hồng (1 xu), Bắn tim (5 xu), Rosa (10 xu); chỉ chọn quà rõ giá trong khoảng 1–10 xu.

Thư viện portable tại `resources/gifts/`: 96 ID đã đối chiếu, tên/xu/ảnh giữ nguyên. Giá bị che vẫn là chưa biết. Giá/khả dụng quà thật có thể thay đổi theo vùng và thời điểm; đây là snapshot thư viện MT đã xác minh, không phải bảng giá TikTok hiện thời.

## MC và kết nối LIVE

MC chào người mới bằng các câu thay phiên, dẫn màn cá lớn, đọc kết quả, nâng cấp, gãy cần và nhắc luật. App có sẵn 14 câu chung cho hai giọng; lời có tên người/nội dung động cần Internet và dịch vụ TTS. Cache lưu riêng tại máy. Không tự đổi giọng đã chọn khi đọc dự phòng.

Kết nối trực tiếp dùng `tiktok-live-connector`; TikFinity là nguồn tùy chọn riêng. Provider kế thừa và chuẩn hóa từ `duycuf/tiktok-live-kit` (MIT), kèm xử lý DirectLive của dự án. Kênh cần đang LIVE. UI phân biệt đang kết nối, đã nối nhưng chờ tương tác, đã nhận tương tác và lỗi.

Đã kiểm tra nhận tương tác thật trong đợt QA ngày 25–26/11/2026. Không suy ra mọi loại quà/tim thật đều đã xuất hiện trong cửa sổ thử; những luồng đó còn được kiểm tra bằng mô phỏng/integration test.

## Dữ liệu và tài sản

Server chỉ nghe localhost. `data/river-live.json` ở chế độ Node và thư mục app data ở chế độ desktop chứa dữ liệu máy người dùng; không đưa các thư mục này vào Git hoặc gói khách. **Phiên mới** làm mới bảng thi đấu, giữ điểm nâng cần, mồi và bộ sưu tập.

Nhân vật GLB có xương, biểu cảm và tay bám cần bằng IK; nguồn CC0 và quyền tài sản ở [CREDITS](docs/CREDITS.md). Texture sông/cây/đá được tạo cho dự án. Khoảng cân game và nguồn đối chiếu ở [FISH-WEIGHTS](docs/FISH-WEIGHTS-2026-11-25.md).

Dependencies được khóa trong `pnpm-lock.yaml`. Giữ lockfile để tái lập. Repository không cần cấu hình kích hoạt, cookie hoặc dữ liệu tài khoản của các tool khác.
