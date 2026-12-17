# P5: tên Khí Giả sửa trong Admin lên web

Ngày: 2026-12-17 · Trạng thái: **đã duyệt (chủ dự án 2026-12-17, 4 câu trả lời trong chat)** · Theo sau: [`2026-12-17-skin-text-admin-design.md`](2026-12-17-skin-text-admin-design.md) (cùng đường phát hành).

## 1. Mục tiêu

Admin → Khí Giả → **Tổng quan** đã sửa được Tên / Tên đầy đủ / Biệt danh / Thẻ (ghi vào `field_overrides`), nhưng web chưa bao giờ đọc phần này. Đợt này đưa **Tên, Tên đầy đủ, Biệt danh** lên web, theo đúng cách đã làm cho tên và mô tả skin.

## 2. Quyết định (chủ dự án 2026-12-17)

| # | Quyết định |
|---|---|
| N1 | Phát hành **Tên + Tên đầy đủ + Biệt danh**. **Thẻ** vẫn đi qua workbook, vì là thuật ngữ dùng chung và làm khoá cho bộ lọc theo thẻ. |
| N2 | **Xoá hẳn** nút "Sửa" ngay trên trang Tổng quan công khai (`characterInlineEdit.js` + CSS). Mọi tab đã có link "Sửa trong Admin". |
| N3 | "Cách nhận" của skin **không** làm trong đợt này. |
| N4 | Khí Giả mới **vẫn nháp tên trong workbook**. Admin dùng để sửa, bản sửa đè lên workbook. Không có nút "Duyệt bản thô" cho tên Khí Giả. |

## 3. Phát hành

`lore.<hash>.json` thêm mục `names`. Mục này chỉ chứa override; state khác `cleared` / `none`; bỏ giá trị rỗng; sắp xếp theo mã:

```json
{ "version": 1, "characters": { … }, "skins": { … }, "names": { "W0097": { "name_vi": "…", "fullname_vi": "…", "nickname_vi": "…" } } }
```

- Hàm đọc: `loadPublishCharacterTexts(tx)`, viết như `loadPublishSkinTexts` nhưng join bảng `characters`.
- Lưu ở module Tổng quan sẽ gọi `lorePublisher.schedule()`. Đầu module hiện trạng thái xuất bản.
- Bản sao lưu hằng ngày thêm `characterOverrides`.
- Ô Thẻ trong Admin ghi rõ "chỉ lưu, chưa lên web". Ô "Cách nhận" của skin cũng vậy.

## 4. Web

- `mergeCharacterNames(gameData, overlay)` ghi các trường trên vào `gameData.characters[id]`, và trả về số Khí Giả có tên đổi.
- Loader phát **một** sự kiện `whmx:text-overlay` với `detail: { names, skins }`. Sự kiện `whmx:skin-text` cũ được gộp vào đây.
- Router xử lý sự kiện:
  - `names > 0`: vẽ lại trang đang mở, giống khi đổi ngôn ngữ (máy tính → `notify()`, admin → bỏ qua). Riêng trang Khí Giả gọi `resetCharacterDetail()` trước, vì `renderCharacterDetail` bỏ qua khi Khí Giả, tab và ngôn ngữ đều giống lần trước.
  - chỉ `skins > 0`: giữ quy tắc cũ (`/skins`, trang skin, tab Thư Viện).
- **Giới hạn:** HTML dựng sẵn để SEO (prerender) và thẻ meta lấy tên từ `data.json`, nên tên sửa trong Admin chỉ hiện sau khi trang chạy JS. Lần chạy workbook kế tiếp muốn đồng bộ thì làm tay.

## 5. Kiểm thử

- `buildLoreDocument` có mục `names` (đổi khoá, bỏ rỗng, bỏ `tags_vi`).
- `mergeCharacterNames` ghi các trường, đếm số Khí Giả đổi tên, bỏ qua mã không có.
- Test của publisher và repo giả.
- Dev 3003: sửa Biệt danh của một Khí Giả, xuất bản, kiểm trang Khí Giả, danh sách và ô tìm kiếm. Sau đó trả về gốc.
