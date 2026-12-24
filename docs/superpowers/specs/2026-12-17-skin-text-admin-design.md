# Dịch tên + mô tả trang phục trong Admin

Ngày: 2026-12-17 · Trạng thái: **đã duyệt (chủ dự án 2026-12-17: "viết spec và làm luôn, ko cần hỏi t nữa")** · Không có plan riêng (chủ dự án bảo làm luôn).

## 1. Mục tiêu

Chủ dự án dịch **tên** và **mô tả** (câu thoại / story, `skinFileLanText`) của trang phục trong Admin, rồi bản dịch tự lên web giống Lore, Phòng trà và Lồng tiếng.

Hiện tại, 154 câu mô tả và tên trang phục đều lấy từ `desc_vi` / `name_vi` trong workbook. Đó là bản dịch thô, chủ dự án tự đưa lên. Admin → Khí Giả → **Trang phục** đã sửa được hai trường này (ghi vào `field_overrides`), nhưng bản sửa không bao giờ lên web (backlog P5).

**Ngoài phạm vi:**
- trường "Cách nhận" (`obtain_vi`): vẫn sửa được trong Admin nhưng không phát hành;
- tên và thẻ của Khí Giả;
- bật lại nút sửa nhanh ngoài web (phần còn lại của P5);
- thoại lồng tiếng theo trang phục (đã nằm trong module Lồng tiếng).

## 2. Quyết định (chủ dự án 2026-12-17)

| # | Quyết định |
|---|---|
| S1 | Chỉ dịch **tên + mô tả**. |
| S2 | Dùng module **Trang phục** đang có, không làm module mới. |
| S3 | 154 bản thô **giữ làm điểm xuất phát**: web vẫn hiện bản thô cho tới khi chủ dự án sửa hoặc duyệt. |
| S4 | Skin mới **không nháp VI vào workbook** nữa (cả tên lẫn mô tả). Chủ dự án dịch trong Admin. **Thay 2026-12-25:** Claude dịch trước vào workbook, chủ dự án sửa sau trong Admin (xem `WHMX_COMMANDS.md` mục B). |

## 3. Dữ liệu

Không có migration. Chỉ dùng `field_overrides` (`name_vi`, `description_vi`) của các thực thể skin.
- Câu **có override** (state khác `cleared`/`none`) = bản chủ dự án đã duyệt, sẽ được phát hành.
- Câu **không có override** = bản thô (giá trị nguồn từ workbook, đã có sẵn trong `data.json`).

**Duyệt bản thô:** hiện tại, lưu một giá trị bằng đúng nguồn thì không làm gì cả nếu chưa có override. `planFieldChange` sẽ đổi để tình huống này **tạo override bằng đúng giá trị nguồn**:
- điều kiện: chưa có override đang hoạt động, và client gửi chữ **không rỗng** đúng bằng nguồn;
- gửi rỗng/null khi chưa có override thì vẫn không làm gì;
- khi đã có override, gửi đúng nguồn thì vẫn là "trả về gốc".

Client chỉ gửi giá trị bằng nguồn khi người dùng bấm "Duyệt bản thô" (`changesFor` với `confirmed` + `official:false`). Vì vậy nhánh mới không ảnh hưởng tới cách sửa thông thường.

## 4. Phát hành

`lore.<hash>.json` có thêm mục `skins` (chỉ chứa override; có tối đa 2 khoá cho mỗi skin):

```json
{ "version": 1, "characters": { … }, "skins": { "A0001003": { "name_vi": "…", "story_vi": "…" } } }
```

- `loadPublishSkinTexts(tx)`: `field_overrides` join `skins` theo `entity_id`, lấy `field_name ∈ {name_vi, description_vi}` và state ∉ {`cleared`, `none`}.
- `buildLoreDocument(profiles, skins)`: `description_vi` → `story_vi`. Sắp xếp theo mã skin để hash ổn định. Bỏ giá trị rỗng.
- Phát hành trong vòng `publishLore` đang có (chung khoá, chung pointer). Lưu trong module Trang phục sẽ gọi `lorePublisher.schedule()` (~30 giây).
- Bản sao lưu hằng ngày thêm `skinOverrides`: các override skin, cả ba trường.
- Neon: mỗi lần phát hành đọc thêm khoảng 300 dòng nhỏ. Không đáng kể.

## 5. Web

- `mergeLoreOverlay` ghi `name_vi` / `story_vi` của các skin trong `overlay.skins` vào `gameData.characters[*].skins[*]`. Hàm trả về số skin đã đổi chữ.
- `loader.js`: nếu có skin đổi chữ thì phát sự kiện `whmx:skin-text`.
- `router.js`: nghe `whmx:skin-text`. Nếu trang đang mở là `/skins`, trang chi tiết skin, hoặc tab Trang phục của Khí Giả thì gọi `handleRoute()` (vẽ lại tại chỗ, giống khi đổi ngôn ngữ). Các trang khác đọc `gameData` khi vẽ, nên lần mở sau tự đúng.
- Overlay lỗi: web hiện bản thô như hiện nay.

## 6. Admin (module Trang phục)

- Thanh đầu module: "x/y đã duyệt" (đếm trường tên + mô tả; mô tả chỉ tính khi có chữ Trung). Bên cạnh là trạng thái xuất bản và nút "Xuất bản ngay" (chỉ chủ dự án), giống Lore.
- Danh sách skin: thêm chấm trạng thái giống Lore. Chấm vàng = còn bản thô, chấm xám = đã duyệt hết, chấm rỗng = chưa có bản Việt.
- Ô Tên / Mô tả: khi chưa có override và có bản thô, ô hiện "Bản thô" và nút **"Duyệt bản thô"**. Bấm thì hiện "Sẽ lưu thành bản chính thức" rồi lưu bằng SaveBar như thường. Ô "Cách nhận" không có nút này.
- Lưu xong → `lorePublisher.schedule()`.
- Không đổi giao diện lớn, nên không chạy huashu.

## 7. Ngày ra bản mới

*(Thay 2026-12-25, xem S4.)* `docs/WHMX_COMMANDS.md` mục B và skill `whmx-localization` thêm quy tắc: dòng SKIN mới **để trống** `name_vi` / `desc_vi`, không nháp. Chủ dự án dịch trong Admin Trang phục sau khi chạy `import-character-skin`.

## 8. Kiểm thử

- `planFieldChange`: duyệt bản thô tạo override; null khi chưa có override thì không làm gì; đã duyệt rồi gửi đúng nguồn thì không làm gì.
- `buildLoreDocument`: mục `skins` (đổi tên khoá, bỏ rỗng, thứ tự ổn định). Không có skin thì vẫn là `{}`.
- `mergeLoreOverlay`: ghi tên/mô tả, đếm số skin đã đổi, bỏ qua skin không có.
- `publishLore` test: repo giả có `loadPublishSkinTexts`.
- Thử trên dev 3003 với DB development: sửa một skin và duyệt bản thô một skin khác, xuất bản, xem `/skins`, trang chi tiết skin và tab Trang phục ở 1440 và 390. Sau đó **trả hai skin thử về gốc** rồi xuất bản lại.
