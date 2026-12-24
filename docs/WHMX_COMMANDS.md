# WHMX — Lệnh hữu dụng (theo quy trình)

> Cập nhật 2026-09-29. Thay cho phần lệnh trong `../WHMX_COMMAND_CHEATSHEET.md` (bản 2026-09-15 của owner, vẫn giữ
> để tra chi tiết: `adb` thủ công, đọc manifest, grep…). Nguồn: `NeoArtifacts.py --help`, runbook N2
> (`plans/WHMX_DATA_PIPELINE_PLAN_2026-09-24.md` §4), `NeoArtifacts/RUNTIME_UPDATE_CAPTURE_RUNBOOK.md`, file trạng thái.
>
> - Lệnh viết cho **Git Bash**. Khối nào ghi *PowerShell* thì chạy trong PowerShell.
> - ⚠️ = ghi dữ liệu thật (DB production, R2, workbook, deploy) → chạy bản xem trước (`--plan` / `--dry-run` / `--check`) trước.
> - Không nhớ option: `python NeoArtifacts.py <lệnh> --help`, `python tools/<tool>.py --help`.

---

## 0. Biến dùng chung (dán một lần mỗi cửa sổ Git Bash)

```bash
WHMX="/d/BaiTapCode/WHMX"
NEO="$WHMX/NeoArtifacts"
CALC="$WHMX/WhmxCalc"
ADB="/d/Program Files/Netease/MuMuPlayer/nx_device/15.0/shell/adb.exe"
DEVICE="127.0.0.1:16384"          # lấy serial thật từ "$ADB" devices -l; KHÔNG dùng emulator-5554 cũ
PACKAGE="com.cipaishe.wuhua.bilibili"
SNAPSHOT="r3130-20261022T032356583723Z"   # snapshot hiện hành: xem Assets/runtime_snapshots/current_authoritative_snapshot.json
```

---

## 1. Lệnh đơn lẻ (không cần quy trình)

| Việc | Lệnh | Ghi chú |
|---|---|---|
| **Có bản cập nhật game chưa? (nhanh, không cần MuMu)** | `cd "$NEO" && python NeoArtifacts.py status` | Đọc APK/launch/packet_config từ server, chỉ đọc |
| Xem snapshot hiện hành | `cat "$NEO/Assets/runtime_snapshots/current_authoritative_snapshot.json"` | `snapshot_id` + `build_ab_version` (vd. r3026) |
| Danh sách lệnh NeoArtifacts | `python NeoArtifacts.py --help` | 16 lệnh: status, download, masterdata, split-cfc, decrypt-assets, deserialize, verify-legacy, painting, painting-plan, adb-pull-drawing, snapshot-create, runtime-snapshot, character-assets, character-sync, huanzhang-sync, runtime-update |
| MuMu có kết nối không | `"$ADB" devices -l` | Phải thấy `127.0.0.1:16384  device` |
| Web chạy local (chỉ trang public) | `cd "$CALC" && npm run dev` | http://localhost:5173 — **không** có lore/build overlay |
| Web + API local (có Admin, lore, build) | `cd "$CALC" && npx vercel dev --listen 3003` | DB **development** (`.env.local`) |
| Test | `npm test` · `npm run test:tools` · `npx tsc --noEmit -p tsconfig.json` · `npm run build` | `build` also prerenders ~940 pages + sitemap into `dist/` (`tools/prerender.mjs`, needs `VITE_LORE_POINTER_URL` for tier list pages). Locally serve with `npx vite preview` and open paths with a trailing `/` |
| Kiểm dữ liệu | `python tools/validate_data.py` · `validate_public_output.py` · `validate_skin_roster.py` · `validate_skin_assets.py` | chạy trong `$CALC` |
| Log Vercel production | `npx vercel logs https://whmxsite.vercel.app --json` | |
| Deployment đang là Production | `npx vercel inspect https://whmxsite.vercel.app` | |
| Refresh fixtures MasterData (cho test Build) | `node scripts/export-masterdata-fixtures.mjs` | đọc `../NeoArtifacts` |
| Kiểm cú pháp Python NeoArtifacts | `python -m py_compile NeoArtifacts.py character_assets.py huanzhang_assets.py` | im lặng = OK |

---

## 2. Quy trình: kết nối + root MuMu (bước đầu của mọi quy trình dùng ADB)

Mở MuMu (đúng instance có game), rồi:

```bash
"$ADB" connect "$DEVICE"
"$ADB" -s "$DEVICE" root
"$ADB" connect "$DEVICE"            # root làm adbd khởi động lại → connect lại
"$ADB" devices -l                   # thấy: 127.0.0.1:16384  device
"$ADB" -s "$DEVICE" shell id        # thấy: uid=0(root)
```

`devices` trống dù MuMu đang mở:

```bash
"$ADB" kill-server && "$ADB" start-server && "$ADB" connect "$DEVICE" && "$ADB" devices -l
```

Tắt/mở lại MuMu là phải làm lại cả khối này.

---

## 3. Quy trình: kiểm tra có cập nhật (chỉ đọc, không ghi gì)

1. Không cần MuMu: `cd "$NEO" && python NeoArtifacts.py status` — so version server với bản đang có.
2. Mở game trong MuMu cho nó **tự cập nhật xong** tới màn hình chính.
3. MuMu preflight (§2).
4. So baseline local ↔ MuMu ↔ server:

```bash
cd "$NEO"
python NeoArtifacts.py runtime-update check --snapshot "$SNAPSHOT"
python NeoArtifacts.py runtime-update plan  --snapshot "$SNAPSHOT"   # liệt kê bundle mới/đổi, chưa pull gì
```

`check` báo build AB của baseline (vd. r3026), của MuMu và của server. Nếu MuMu mới hơn baseline → có cập nhật → §4.

---

## 4. Quy trình: ngày ra nhân vật mới (runbook N2 → N3)

Làm theo đúng thứ tự. `NEW_ID` = mã nhân vật mới (vd. `D0190`), lấy từ MasterData, **không đoán từ tên**.

**A. Dữ liệu thô (NeoArtifacts)**

```bash
cd "$NEO"
python refresh_masterdata.py        # backup MasterData → MasterData_Backups/, tải CFC/lang mới, in status trước/sau
```

Kiểm `MasterData/provenance/launch_*.json` mới nhất khớp bản game đang chạy.

MuMu: game đã tự cập nhật xong → §2 preflight → rồi:

```bash
python NeoArtifacts.py runtime-update check --snapshot "$SNAPSHOT"
python NeoArtifacts.py runtime-update plan  --snapshot "$SNAPSHOT"
python NeoArtifacts.py runtime-update apply --snapshot "$SNAPSHOT" --dry-run     # thử, không ghi
python NeoArtifacts.py runtime-update apply --snapshot "$SNAPSHOT" --notes "release NEW_ID"   # ⚠️ pull bundle + MasterData, tạo snapshot mới
```

`apply` in ra **snapshot mới** → cập nhật biến: `SNAPSHOT="<id mới>"`.

```bash
python NeoArtifacts.py character-sync NEW_ID --snapshot "$SNAPSHOT" --plan
python NeoArtifacts.py character-sync NEW_ID --snapshot "$SNAPSHOT" --adb "$ADB" --device "$DEVICE" --package "$PACKAGE"   # ⚠️ xuất ảnh vào Assets/characters/NEW_ID/
# nếu nhân vật có Hoán Chương:
python NeoArtifacts.py huanzhang-sync --snapshot "$SNAPSHOT" --plan
python NeoArtifacts.py huanzhang-sync --snapshot "$SNAPSHOT" --adb "$ADB" --device "$DEVICE" --package "$PACKAGE"
```

Kết quả phải là `COMPLETE` (xem `Assets/characters/NEW_ID/manifest.json`).

**B. Bản dịch (workbook)**

```bash
cd "$CALC"
python tools/sync_masterdata_incremental.py --character NEW_ID --dry-run --cleanup-internal    # xem các dòng sẽ thêm (bỏ controller nội bộ như D0183)
python tools/sync_masterdata_incremental.py --character NEW_ID --apply --cleanup-internal      # ⚠️ ghi workbook (có backup) — CHỈ nhân vật mới
# trang phục mới (skinType 3) của nhân vật ĐÃ CÓ: chỉ sheet SKIN (không chạy các sheet khác cho nhân vật cũ)
python tools/sync_masterdata_incremental.py --character OLD_ID --sheets SKIN --dry-run
python tools/sync_masterdata_incremental.py --character OLD_ID --sheets SKIN --apply           # ⚠️
# Hoán Chương MỚI của nhân vật ĐÃ CÓ (vd. A0144/A0170 ở r3057): KHÔNG chạy audit_incremental_character_coverage.py --apply
# (thêm cả trăm dòng lạ). Làm như state file §8 "Release day": apply_huanzhang_coverage_transaction.py với SNAPSHOT_ID/TARGETS
# mới + apply_source_rows chỉ cho skill HUANZHANG_LINKED (<ID>061) và buff của nó; kiểm bằng validate_data (HUANZHANG_COVERAGE)
```

Dịch các dòng mới theo batch (skill `whmx-localization` §6 + `game-translator`). Series mới: tên VI chỉ khi owner duyệt.
**Sheet SKIN — dịch trước luôn (owner 2026-12-25, thay quy tắc 2026-12-17 "để trống"):** dòng trang phục mới được Claude dịch ngay cùng đợt:
`skin_name_vi` (Hán-Việt), `desc_vi` (văn phong tự nhiên, đúng cách xưng hô của Khí Giả), `obtain_vi` (dùng lại câu đã có), `status` = TRANSLATED.
Chỉ điền ô đang trống. `import-character-skin` đưa bản này vào DB làm "bản thô"; owner muốn sửa thì sửa trong Admin → Khí Giả → Trang phục,
bản sửa trong Admin luôn thắng bản trong workbook (spec `superpowers/specs/2026-12-17-skin-text-admin-design.md`).
Hồ sơ, phòng trà, lồng tiếng, Từ điển vẫn để owner dịch trong Admin.

**C. Ảnh + dữ liệu web**

```bash
python tools/copy_assets.py                     # NeoArtifacts → public/assets (avatar, skill icon, Hoán Chương…)
python tools/publish_assets.py --dry-run
python tools/publish_assets.py                  # ⚠️ upload card/drawing/archive lên R2
python tools/build_web_data.py                  # workbook → generated_localization.json → public/data.json
# Lồng tiếng (tab "Lồng Tiếng") — nhân vật mới / bundle character_<id> có trong Xuat/CapNhat_*/Audio/NhanVat của `whmx.py update`
#   (cd ../WHMX_Tool/CDN && python whmx.py voice --only character_v0187)   # mỗi nhân vật một lần; ra Xuat/Audio/voice_nhanvat.json + mp3
python tools/build_voice_data.py --merge            # gộp vào public/voice (KHÔNG bỏ --merge: thiếu nó là xóa mọi nhân vật không có trong lần xuất)
python tools/publish_voice.py                       # ⚠️ mp3 → R2 (--dry-run trước)
#   bước D import-character-profile đọc public/voice → câu thoại vào DB để dịch ở Admin "Lồng tiếng"
# Âm nhạc + Thư viện ảnh — mỗi bản cập nhật (BGM, CG màn hình chờ, nền sảnh, KV, bưu thiếp, CG truyện mới). Xem §12
#   (cd ../WHMX_Tool/CDN && python whmx.py bgm && python whmx.py gallery)   # bản đầy đủ vào CDN/Xuat (~700 MB nhạc + ~1,4 GB ảnh)
python tools/build_music_data.py && python tools/build_gallery_data.py      # in "chưa dịch N": dịch vào localization/music_vi.json / tools/gallery_vi.json rồi chạy lại
python tools/publish_music.py && python tools/publish_gallery.py            # ⚠️ R2 (chỉ đẩy file mới/đổi; --dry-run để đếm)
# Trang chủ (hero KV + phiên bản + sự kiện + banner) — KHÔNG được bỏ, kể cả khi bản cập nhật chỉ có banner/skin
python tools/publish_banner_art.py --skip-extract   # ⚠️ PoolBg/PoolIcon/KV mới → R2 (bỏ --skip-extract nếu PNG chưa có trong NeoArtifacts/Assets/banners)
python tools/build_banner_data.py                   # in ra "version 3.5下, hero KV3502": phải là phiên bản của banner MỚI
#   in "Tên sự kiện chưa dịch: …" → dịch vào tools/event_vi.json (CN → VI, Hán-Việt cho tên thơ; 试炼 = Thí Luyện) rồi chạy lại
```

Hero/phiên bản chọn **lúc build**: phiên bản kế tiếp được hiện ngay khi banner đầu tiên của nó mở (banner mở trước phiên bản
~2 ngày, vd. r3196: banner 01/12, 3.5下 từ 03/12). Build **trước** giờ banner mới mở thì trang chủ vẫn giữ phiên bản cũ →
chạy lại `build_banner_data.py` + deploy sau giờ mở banner. Bước F kiểm trang chủ.

Icon mới chưa có pipeline (vd. `Speciality_*` của Thâm tạo, item icon): tra `D:\BaiTapCode\WHMX\allsprites_manual_scan\INDEX.csv`, chép file từ `Packet61_AllSprites` vào `public/assets/styles/` hoặc `public/assets/items/`.

**D. DB production** (⚠️ mỗi lệnh ghi cần owner đồng ý; thiếu `--env-file=.env.production.local` là chạy vào DB development)

```bash
node --env-file=.env.production.local scripts/import-character-skin.mjs --check
node --env-file=.env --env-file=.env.production.local scripts/import-character-skin.mjs          # ⚠️
node --env-file=.env.production.local scripts/import-character-profile.mjs                       # plan
node --env-file=.env.production.local scripts/import-character-profile.mjs --apply               # ⚠️
node --env-file=.env.production.local scripts/import-game-references.mjs                         # plan (vũ khí, dòng thuộc tính, Thâm tạo…)
node --env-file=.env.production.local scripts/import-game-references.mjs --apply                 # ⚠️
```

Phải chạy **trước** bước E, nếu không nhân vật mới giữ profile cũ (mã K/T/S/P thô) và thiếu trong lore R2.

`import-character-skin` **không có chế độ plan** (`--check` chỉ kiểm nguồn); plan profile chỉ thấy nhân vật mới **sau** khi import skin
(nhân vật chưa có trong DB → `skippedRawCharacters`). Nên: skin → plan profile → apply profile → plan/apply game references.

`import-character-profile.mjs` nhập luôn **phòng trà** (chủ đề, trà yêu thích, lời bình, lời kết): xem §11. Nó đọc bảng ngôn ngữ đã giải mã của lần `refresh_masterdata.py` mới nhất, nên phải chạy **sau** bước A.

**E. Ghép lore, kiểm, build**

```bash
node --env-file=.env.production.local scripts/export-profile-overlay.mjs --shape v2 | python tools/apply_profile_overlay.py
python tools/validate_data.py && python tools/validate_skin_roster.py && python tools/validate_skin_assets.py && python tools/validate_public_output.py
npm test && npm run build
git diff --stat public/data.json                # xem toàn bộ thay đổi data.json trước khi commit
```

**F. Lên site** (owner xem trước)

```bash
git fetch origin && git merge-base --is-ancestor origin/main HEAD && git push origin HEAD:main && git push origin HEAD   # ⚠️ deploy
LORE_PUBLISH_PREFIX=lore/production/ node --env-file=.env --env-file=.env.production.local scripts/publish-lore.mjs   # ⚠️ (hoặc nút "Xuất bản ngay" trong Admin)
```

Rồi prune Vercel (§8). Sau đó kiểm trang nhân vật mới trên https://whmxsite.vercel.app (Tổng quan, Thông Tin, Build, Hồ Sơ)
**và trang chủ**: hero/tiêu đề phiên bản là phiên bản mới, ảnh KV hiện, banner mới nằm đầu "Banner đang mở"; /music có nhạc mới, /gallery có ảnh mới ở đầu tab;
tab **Lồng Tiếng** của nhân vật mới phát được.

---

## 5. Quy trình: đồng bộ ảnh nhân vật (khi thiếu/hỏng ảnh, không có bản game mới)

```bash
cd "$NEO"
# §2 MuMu preflight trước
python NeoArtifacts.py character-sync D0183 --snapshot "$SNAPSHOT" --plan                   # một nhân vật
python NeoArtifacts.py character-sync D0183 --snapshot "$SNAPSHOT" --adb "$ADB" --device "$DEVICE" --package "$PACKAGE"
python NeoArtifacts.py character-sync --all --snapshot "$SNAPSHOT" --plan                  # tất cả (134)
python NeoArtifacts.py character-sync --all --snapshot "$SNAPSHOT" --adb "$ADB" --device "$DEVICE" --package "$PACKAGE"
cd "$CALC" && python tools/copy_assets.py
```

Bỏ `--snapshot` = tạo snapshot mới từ MuMu (cần `--adb/--device/--package`). Kết quả mong đợi: `characters_failed: 0`, `remote_missing: 0`, `md5_mismatch: 0`.

---

## 6. Quy trình: Hoán Chương

```bash
cd "$NEO"
python NeoArtifacts.py huanzhang-sync --snapshot "$SNAPSHOT" --plan
# §2 MuMu preflight
python NeoArtifacts.py huanzhang-sync --snapshot "$SNAPSHOT" --adb "$ADB" --device "$DEVICE" --package "$PACKAGE"
cd "$CALC" && python tools/copy_assets.py
```

Đọc kết quả: `Assets/huanzhang/manifest.json` → `status` phải `COMPLETE`.

---

## 7. Quy trình: sau khi dịch trong workbook → lên site

```bash
cd "$CALC"
python tools/build_web_data.py
git diff --stat public/data.json               # workbook có sửa của owner: nếu đổi ngoài phần định sửa → dừng, hỏi
python tools/validate_data.py && python tools/validate_public_output.py
npm test && npm run build
# commit data.json → push như §4-F
```

Bản dịch lore / từ điển / build sửa trong **Admin** thì không cần bước này: tự xuất bản ~30 giây sau khi lưu.

---

## 8. Quy trình: prune Vercel (giữ 5 bản mới nhất)

```bash
cd "$CALC"
npx vercel inspect https://whmxsite.vercel.app        # nhớ url Production — bản này luôn giữ
npx vercel ls whmxsite --format=json                  # > 20 bản thì thêm --next <pagination.next>
npx vercel remove <url-cũ> --yes                      # ⚠️ lặp cho từng bản ngoài 5 bản mới nhất
# ⚠️ Đừng lấy URL bằng grep trên `vercel ls` dạng bảng: nó in mỗi URL 2 lần (bảng + danh sách cuối),
#    `tail -n +6` khi đó xoá cả production (2026-12-01 site 404). Lấy URL từ --format=json, sort theo createdAt.
```

---

## 9. Quy trình: migration DB

```bash
npm run db:migrate -- --target=development
node --env-file=.env.production.local scripts/db-migrate.mjs --target=production    # ⚠️ owner đồng ý
```

---

## 10. Quy trình nghiên cứu: ghi lại một lần game tự cập nhật (tcpdump) — hiếm dùng

Chi tiết + cảnh báo: `NeoArtifacts/RUNTIME_UPDATE_CAPTURE_RUNBOOK.md`. Chạy trong **PowerShell** (tránh Git Bash đổi đường dẫn Android). Chỉ khi có bản cập nhật thật mà game **chưa mở**.

```powershell
cd D:\BaiTapCode\WHMX\NeoArtifacts
$adb = 'D:\Program Files\Netease\MuMuPlayer\nx_device\15.0\shell\adb.exe'
$device = '127.0.0.1:16384'      # runbook ghi emulator-5554 (cũ) — dùng serial thật từ adb devices
$package = 'com.cipaishe.wuhua.bilibili'
$outputRoot = 'emulator_capture\runtime_updates'
python tools\capture_runtime_update.py doctor  --adb $adb --device $device --package $package --output-root $outputRoot
python tools\capture_runtime_update.py prepare --adb $adb --device $device --package $package --output-root $outputRoot   # game phải đang đóng
$capture = '<đường dẫn prepare in ra>'
python tools\capture_runtime_update.py start  --adb $adb --device $device --package $package --output-root $outputRoot --timeout-seconds 7200 $capture
#   → thấy CAPTURE_ARMED → mở game một lần, chờ cập nhật xong tới màn hình chính
python tools\capture_runtime_update.py status --adb $adb --device $device --package $package --output-root $outputRoot $capture
python tools\capture_runtime_update.py finish --adb $adb --device $device --package $package --output-root $outputRoot --confirm-main-screen $capture
python tools\capture_runtime_update.py analyze --write-reports $capture
```

Chỉ chia sẻ `reports/analysis.json` và `reports/summary.md` (PCAP/PlayerPrefs có thể chứa định danh).

---

## 11. Quy trình: Phòng trà (品茗) khi game cập nhật

Phòng trà đi chung luồng lore hồ sơ (spec `docs/superpowers/specs/2026-10-03-tea-room-design.md`). Không có bước riêng:
mỗi lần chạy importer profile ở §4-D là phòng trà được nhập lại. Phần này nói **cái gì tự chạy, cái gì phải nhìn**.

**Nguồn** (đọc tự động, chỉ đọc): `MasterData/json/playerAskMap.json` (chủ đề + câu đáp), `highteaCharacterMap.json`
(trà yêu thích, khóa lời bình, lời kết), `itemMap.json` (tên + mô tả trà) và bảng ngôn ngữ đã giải mã mà provenance
mới nhất trỏ tới (`MasterData/provenance/launch_*.json` → `language_decoded_path`, vd. `captures/<lần tải>/lang/5696_cn.json`;
`refresh_masterdata.py` tạo file này từ `.bin`).

```bash
cd "$CALC"
node scripts/import-character-profile.mjs --check                                           # không DB: đếm + teaOdd + teaOwnResult
node --env-file=.env.production.local scripts/import-character-profile.mjs                 # plan (chỉ đọc)
node --env-file=.env.production.local scripts/import-character-profile.mjs --apply         # ⚠️ owner đồng ý
LORE_PUBLISH_PREFIX=lore/production/ node --env-file=.env --env-file=.env.production.local scripts/publish-lore.mjs   # ⚠️
```

Đọc kết quả `--check` / plan:

| Thấy gì | Nghĩa là | Làm gì |
|---|---|---|
| `teaOdd: []` | mọi nhân vật đúng khuôn 8 chủ đề / 2 câu mở / 2 câu tiếp | bình thường |
| `teaOdd: ["X0123"]` | game đổi khuôn phòng trà của nhân vật đó | vẫn nhập được (theo đúng dữ liệu); mở tab Phòng Trà của nhân vật đó kiểm bố cục |
| `teaOwnResult: ["X0123"]` | bài thơ kết của nhân vật đó khác bài chung | đã nhập thành `tea.result` riêng; dịch trong Admin → Phòng trà |
| `PROFILE_IMPORT_FAILED: playerAskMap has no topic …` | `TopicNext` trỏ tới chủ đề không tồn tại | dữ liệu game lỗi/thiếu: kiểm MasterData đúng bản đang chạy (§3), không sửa tay |
| `… itemMap has no tea 81016 …` | game thêm loại trà mới mà `itemMap` chưa có | MasterData chưa đủ: chạy lại `refresh_masterdata.py` |
| `… language table has no highteaLan_hightea_comment…` | file ngôn ngữ cũ hơn MasterData | chạy `refresh_masterdata.py` (§4-A) rồi chạy lại importer |
| `textUpdates` có `source_changed` | game sửa chữ Trung của câu đã dịch | bản dịch cũ bị giữ lại, không lên site cho tới khi lưu lại trong Admin → Phòng trà |

**Nhân vật mới:** không cần làm gì thêm. Importer tạo 33 đoạn (14 chủ đề hỏi/đáp, 3 lời bình, 2 lời kết) và tab Phòng Trà
hiện chữ Trung cho tới khi dịch. **Loại trà mới:** importer thêm thuật ngữ `tea` (tên + mô tả) để dịch ở Admin → Từ điển → Lore
→ "Trà"; icon là `public/assets/items/itemicon_<id>.png` do `tools/copy_assets.py` chép cùng các icon vật phẩm (thiếu icon →
tab vẫn hiện, chỉ mất hình). **Sprite phòng trà** (`public/assets/tea/`: tim, cuộn chỉ, chữ 缘起/相知/契合) lấy từ
`uiatlas_uiteatastsip.ab` (README trong thư mục): chỉ cần lấy lại nếu game đổi giao diện phòng trà.

**Dịch:** Admin → Khí Giả → (nhân vật) → **Phòng trà** (câu hỏi/đáp, lời bình, lời kết; có ghi "Phản ứng: thích / bối rối"),
Admin → Từ điển → Lore → **Trà** (15 loại trà: tên + mô tả) và **Phòng trà** (3 tên chặng + bài thơ kết dùng chung). Lưu xong
tự xuất bản ~30 giây, như lore.

## 12. Quy trình: banner và nhạc (dữ liệu tĩnh trên site)

```bash
# banners.json — chạy khi có banner mới (ngày ra bản). Thoát mã 1, không ghi gì, nếu có banner bị đề ngày sai (misdated)
python tools/build_banner_data.py --now $(date +%s)
# hero/phiên bản/sự kiện: phiên bản đang chạy, hoặc phiên bản kế tiếp khi banner của nó đã mở (display_time); KV ảnh lấy theo cùng quy tắc
# vị trí nhân vật trên banner: có banner/skin mới → tạo trang chỉnh, kéo ảnh + lăn chuột zoom, bấm "Tải banner_focus.json"
PYTHONIOENCODING=utf8 python tools/banner_focus.py --sheet      # mở scratch/banner_focus_sheet.html
cp ~/Downloads/banner_focus.json tools/banner_focus.json         # rồi chạy lại build_banner_data.py
# music.json — nhãn phiên bản cần MasterData (--master)
python tools/build_music_data.py --help
# Mặc định đọc WHMX_Tool/CDN/Xuat: Audio/bgm (whmx.py bgm), Lore_r<mới nhất>/INDEX.tsv (whmx.py gallery/lore tự tạo),
# CapNhat_* (nhạc "mới" = có trong lần `whmx.py update` mới nhất; lưu vào tools/music_first_seen.json)
# gallery.json — Gallery_r<mới nhất>/INDEX.json + PhienBan/r<mới nhất>/masterdata. Các tab trừ CG truyện xếp mới lên đầu
# (newest_first: màn hình chờ = thứ tự dòng collectCGs, nền sảnh/bưu thiếp/ngoại cần = Id số, KV = StartTime LoginBackgroundMap,
#  nền sự kiện = bản đầu tiên thấy nó, tools/gallery_first_seen.json)
# Tab: CG truyện / Nền truyện (〔背景 bg…〕 trong lore) / Tranh chibi (images/novel/storyboard, thư mục con = truyện) — ba tab này
# chia nhóm theo truyện như CG truyện; Màn hình chờ, Hình nền sảnh, KV, Nền sự kiện, Ngoại cần (DispatchStoryMap), Bưu thiếp.
# Nền sự kiện: whmx.py gallery quét mọi ui_*.ab, lấy texture ui_hd_*_bj/_bg/_kv rộng ≥1280 → có cả lớp ghép trong suốt, khung UI
# trơn, bản gần trùng. Mỗi bản: xem ảnh event/ MỚI (chưa có trong gallery_first_seen.json), cái không phải tranh hoàn chỉnh
# thì thêm ["event", "<id>"] vào tools/gallery_skip.json rồi build lại.
python tools/build_gallery_data.py --strings   # liệt kê chữ CN chưa có trong tools/gallery_vi.json
```

---

## Nguyên tắc

- NeoArtifacts = dữ liệu thô + ảnh (không dịch). Workbook = bản dịch VI. `public/data.json` = sinh ra, không sửa tay.
- Không suy ý nghĩa từ hình dạng ID (`docs/WHMX_MASTERDATA_ID_CONVENTIONS(5).md`).
- Ghi workbook: dry-run → backup → apply → audit. Ghi DB production / R2 / deploy: xem trước → owner đồng ý → chạy.
- Không bao giờ: `pm clear`, xoá cache/data game, thay `data.dat`, `git reset --hard`/`clean`, push khi `origin/main` không phải tổ tiên của HEAD.
