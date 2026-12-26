# ขั้นตอนที่เจ้าของต้องกดเอง ก่อนเปิดให้คนทั่วไป (24 ธ.ค. 2026)

ทำทีละข้อจากบนลงล่าง ทุกข้ออยู่ในบัญชีของคุณ ผู้ช่วย AI กดแทนไม่ได้
**ห้ามส่ง secret, token หรือรหัสผ่านในแชต** วางจากหน้าหนึ่งไปอีกหน้าหนึ่งเท่านั้น และห้ามแคปหน้าจอตอนค่าเหล่านี้แสดงอยู่

| ข้อ | งาน | จำเป็นก่อน | มีค่าใช้จ่าย |
| ---: | --- | --- | --- |
| 1 | เปลี่ยน Upstash token | เปิดให้ใครก็ตามใช้ | ไม่มี |
| 2 | เปิดข้อมูลสำรอง (Supabase Pro) | ให้เด็กใช้ | ประมาณ $25/เดือน (Production โปรเจกต์เดียวในองค์กร) |
| 3 | เปลี่ยน Turnstile secret และทดสอบ Staging | เปิด CAPTCHA บน Production | ไม่มี |
| 4 | ส่งเอกสารให้นักกฎหมาย | ให้เด็กใช้ และเปิด CAPTCHA บน Production | ค่านักกฎหมาย |
| 5 | ส่งเอกสารให้โค้ช | ให้เด็กใช้ | ตามที่ตกลงกับโค้ช |
| 6 | เปิด CAPTCHA บน Production | เปิดให้ทุกคน | ไม่มี |
| 7 | แก้ค่าพรีวิวของโปรเจกต์ `ballsai` | ไม่เร่ง เว็บจริงไม่เกี่ยว | ไม่มี |
| 8 | ให้ GitHub ล็อกปุ่ม merge เมื่อการทดสอบไม่ผ่าน | ไม่เร่ง แนะนำให้ทำ | ไม่มี |

**ด่านอายุต่ำกว่า 11 ปีในฐานข้อมูล (SQL128) ลง Production แล้ว** 24 ธ.ค. 2026

**Google OAuth ไม่ต้องทำแล้ว:** เผยแพร่และทดสอบแล้ว 14 ต.ค. 2026 (`login-setup-guide.md` ขั้น 1)

## 1. เปลี่ยน Upstash token

token ตัวเดิมเคยหลุดออกมา จึงต้องเปลี่ยน พอกดแล้วตัวเก่าใช้ไม่ได้ทันที
ระหว่างที่ยังไม่ใส่ตัวใหม่ เว็บยังเปิดได้ แต่การจำกัดจำนวนคำขอจะนับแยกแต่ละเครื่อง (`lib/rate-limit.ts`) จึงควรทำข้อย่อย 1–3 ต่อเนื่องกัน

1. [console.upstash.com](https://console.upstash.com) → Redis → เลือกฐานข้อมูลที่ใช้กับเว็บ → **Reset Credentials** → พิมพ์ชื่อฐานข้อมูลเพื่อยืนยัน
2. คัดลอก **REST token** ใหม่ → Vercel → โปรเจกต์ `ballsai` → Settings → Environment Variables → แก้ `UPSTASH_REDIS_REST_TOKEN` → Save
   ถ้าโปรเจกต์ `ballsai-staging` มีตัวแปรนี้และใช้ฐานข้อมูลเดียวกัน ให้แก้ด้วย
3. Vercel → Deployments → รายการบนสุด → **Redeploy**
4. บอกผู้ช่วยว่า "เปลี่ยน Upstash แล้ว" ผู้ช่วยจะดู log ว่ามีข้อผิดพลาดไหม

## 2. เปิดข้อมูลสำรอง

ตอนนี้ Production ไม่มีข้อมูลสำรองเลย ถ้าฐานข้อมูลพัง ข้อมูลหายหมด ([ข้อมูลที่ค้นไว้](research/supabase-backups-2026-11-07.md))

1. Supabase → องค์กรที่มีโปรเจกต์ `hivedzrwrrcnjrlirhtv` → Billing → เปลี่ยนเป็น **Pro**
   ดูยอดจริงในหน้ายืนยันก่อนกด ถ้า Staging อยู่องค์กรเดียวกัน จะเพิ่มอีกประมาณ $10/เดือน เว้นแต่ย้าย Staging ออกก่อน
2. วันถัดมา ดูที่ Database → Backups ว่ามีรายการแรก แล้วบอกผู้ช่วย
3. ซ้อมกู้ลงโปรเจกต์ใหม่ 1 ครั้ง (T29) ผู้ช่วยเตรียมรายการตรวจให้ ยังไม่ให้เด็กใช้จนกว่าจะกู้ได้จริง

ข้อมูลสำรองนี้ไม่รวมไฟล์รูปและสลิป และเก็บย้อนหลัง 7 วัน

**ถ้ายังไม่มีงบ:** รอบผู้ใหญ่ 5–10 คนเริ่มได้ โดยบอกผู้ทดสอบว่าข้อมูลอาจหาย
การดาวน์โหลดฐานข้อมูลมาเก็บเองทำได้ แต่ไฟล์นั้นมีข้อมูลส่วนตัวทุกคน จึงไม่ควรใช้เมื่อมีเด็กในระบบ และห้ามเก็บใน GitHub

## 3. Turnstile บน Staging

1. Cloudflare → Turnstile → widget "DOENSAI login" → Settings → Hostname เพิ่ม `ballsai-staging.vercel.app`
2. หน้าเดียวกัน → **Rotate Secret Key** (ตัวเก่ายังใช้ได้อีก 2 ชั่วโมง)
3. วางตัวใหม่ที่ Supabase **Staging** (`vorpnkedpscsqhnrssrl`) → Authentication → Attack Protection → Turnstile → Save
4. ทดสอบที่ `https://ballsai-staging.vercel.app/login`: ขอรหัสทางอีเมลแล้วเข้าได้ และผู้ดูแลเข้าที่ `/login?admin=1` ได้

## 4. ส่งให้นักกฎหมาย

ส่ง 2 ไฟล์: [ข้อมูลสำหรับนักกฎหมาย](legal/privacy-terms-brief.md) (ข้อเท็จจริงและคำถาม) และ
[การทำงานของสมุดสุขภาพ](legal/journal-v2-operations.md)
ได้ข้อความกลับมาแล้วส่งให้ผู้ช่วย ผู้ช่วยจะใส่ตามตัวอักษร ไม่แก้ถ้อยคำ

## 5. ส่งให้โค้ช

ส่ง [ชุดเอกสารให้โค้ชตรวจ](training/coach-review-pack.md) ให้โค้ชที่มีใบอนุญาตหรือนักกายภาพบำบัด 1 คนขึ้นไป
ได้ความเห็นแล้วส่งให้ผู้ช่วยแก้ในแอป

## 6. CAPTCHA บน Production

ทำหลังข้อ 3 ผ่านและนักกฎหมายตอบเรื่อง Cloudflare แล้วเท่านั้น **ลำดับสำคัญ ถ้าสลับกัน ทุกคนจะขอรหัสทางอีเมลไม่ได้**

1. Vercel → `ballsai` → Environment Variables → เพิ่ม `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = Site key จาก Cloudflare → Redeploy
2. เปิด `https://doensai.com/login` ต้องเห็นช่องยืนยันของ Cloudflare ถ้าไม่เห็น หยุดตรงนี้
3. Supabase **Production** (`hivedzrwrrcnjrlirhtv`) → Authentication → Attack Protection → เปิด CAPTCHA → Turnstile → วาง Secret key
4. ลองขอรหัสทางอีเมล 1 ครั้ง ถ้าเข้าไม่ได้ ให้**ปิด CAPTCHA ใน Supabase ก่อน** แล้วบอกผู้ช่วย

## 7. ค่าพรีวิวของโปรเจกต์ `ballsai` (ไม่เร่ง)

พบ 26 ธ.ค. 2026: ค่า `NEXT_PUBLIC_SUPABASE_ANON_KEY` ฝั่ง **Preview** กลายเป็นข้อความ SQL (น่าจะวางผิดช่องราว 21 ต.ค.) ลิงก์พรีวิวของโปรเจกต์นี้จึงต่อฐานข้อมูลไม่ได้
เว็บจริงและโปรเจกต์ `ballsai-staging` ไม่ได้รับผล ระหว่างนี้ให้ดูพรีวิวจากลิงก์ `ballsai-staging` ใน PR

1. Supabase **Staging** (`vorpnkedpscsqhnrssrl`) → Settings → API Keys → คัดลอก anon public
2. Vercel → `ballsai` → Settings → Environment Variables → แถว `NEXT_PUBLIC_SUPABASE_ANON_KEY` ที่เป็น **Preview** → วางแทน → Save (อย่าแตะแถวของ Production)
3. บอกผู้ช่วย ผู้ช่วยจะเช็ค `/api/health` ของพรีวิวถัดไป

## 8. ให้ GitHub ล็อกปุ่ม merge เมื่อการทดสอบไม่ผ่าน (แนะนำ)

ตอนนี้ PR ที่พังขึ้นเครื่องหมายแดง แต่ยังกด merge ได้ และ merge แปลว่าขึ้นเว็บจริงทันที ทำครั้งเดียวจบ
(ทำหลังจากมี PR ที่รัน `Browser flows` ไปแล้วอย่างน้อย 1 ครั้ง ชื่อจึงจะขึ้นให้เลือก):

1. GitHub → `werawoot/ballsai` → Settings → Rules → Rulesets → **New ruleset** → New branch ruleset
2. ตั้งชื่อ `main` → Enforcement status เลือก **Active** → Target branches เลือก **Include default branch**
3. ติ๊ก **Require status checks to pass** แล้วเพิ่ม 3 ชื่อนี้: `Browser flows`, `Lint and production build`, `Secret scan and dependency audit`
4. **Block force pushes** และ **Restrict deletions** ให้ติ๊กไว้ → Create

ถ้าวันหนึ่งต้องขึ้นเว็บด่วนทั้งที่ยังไม่ผ่าน เปลี่ยน Active เป็น Disabled ชั่วคราวได้จากหน้าเดียวกัน
(ที่มา: [GitHub Docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository) อ่านผ่านผลค้นหา ชื่อปุ่มอาจเปลี่ยนได้)

รายละเอียดเพิ่ม: [captcha-setup.md](captcha-setup.md) · ที่มาของขั้นตอน (อ่าน 24 ธ.ค. 2026 ผ่านผลค้นหา ชื่อปุ่มอาจเปลี่ยนได้):
[Upstash](https://upstash.com/docs/redis/features/credential-protection), [Cloudflare](https://developers.cloudflare.com/turnstile/troubleshooting/rotate-secret-key/index.md)
