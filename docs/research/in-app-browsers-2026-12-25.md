# เปิดเว็บจากในแอปอื่น (LINE, Facebook): อะไรใช้ได้และใช้ไม่ได้ (25 ธ.ค. 2026)

ใช้ตัดสินใจเรื่องปุ่ม "เปิดในเบราว์เซอร์" ที่ `/login` และ `/training/try` (ADR-017 ข้อ 17, `lib/in-app-browser.ts`)
ผู้ทดสอบจะได้รับลิงก์ทาง LINE จึงต้องรู้ว่าเบราว์เซอร์ในแอปทำอะไรไม่ได้

## ข้อเท็จจริง

| เรื่อง | ผล | แหล่ง |
| --- | --- | --- |
| เข้าด้วย Google ในเบราว์เซอร์ที่ฝังในแอป | Google ปฏิเสธ (`403 disallowed_useragent`) นโยบาย "Use secure browsers" ครอบคลุมทั้ง WebView ของ Android และ WKWebView ของ iOS | [Google Developers Blog](https://developers.googleblog.com/en/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/), [Auth0 Support](https://support.auth0.com/center/s/article/disallowed-useragent-403-with-Google-sign-in) |
| เข้าด้วย Facebook ในเบราว์เซอร์ที่ฝังในแอป | Meta เลิกรองรับบน **Android** ตั้งแต่ 5 ต.ค. 2021 บน iPhone ไม่พบประกาศแบบเดียวกัน | [Meta for Developers](https://developers.facebook.com/blog/post/2021/06/28/deprecating-support-fb-login-authentication-android-embedded-browsers/), [Nextend](https://social-login.nextendweb.com/documentation/getting-started/troubleshooting/missing-social-login-on-mobile/) |
| ให้ LINE เปิดเบราว์เซอร์ของมือถือ | ใส่ `openExternalBrowser=1` ในลิงก์ เอกสารของ LINE มีหัวข้อนี้ ("Opening a URL in an external browser") และบทความทดลองใช้ยืนยันว่าได้ผล ใช้กับ LIFF ไม่ได้ (เราไม่ได้ใช้ LIFF) | [LINE Developers](https://developers.line.biz/en/docs/line-login/using-line-url-scheme/#opening-url-in-external-browser), [Classmethod](https://dev.classmethod.jp/articles/line-open-uri-in-external-browser/) |
| รหัสทางอีเมล (OTP) | เป็นคำขอธรรมดาจากหน้าเรา ไม่มีหน้าของ Google หรือ Meta จึงไม่ติดข้อห้ามข้างบน | `app/login/LoginPanel.tsx` |

## สิ่งที่ยังไม่ได้ยืนยัน

- **ยังไม่ได้ลองบนมือถือจริง** ทดสอบได้แค่จำลอง user agent ของ LINE (`scripts/e2e/keep-going-flow.mjs`)
- อ่านจากผลค้นหา ไม่ได้เปิดหน้าเต็มของ LINE และ Google เพราะเครือข่ายของเครื่องที่ใช้พัฒนาไม่อนุญาต
- แหล่งที่พบพูดถึงลิงก์ที่ **กดจากแชต** ส่วนการกดลิงก์แบบนี้จาก **ในหน้าเว็บที่เปิดอยู่ใน LINE แล้ว** ยังไม่มีแหล่งทางการยืนยัน
  หน้าจึงมีทางสำรอง: ถ้ากดแล้วยังอยู่ใน LINE จะบอกให้ใช้เมนู ⋮ แทน และรหัสทางอีเมลใช้ได้เสมอ

## ที่ตัดสินใจ

1. ในแอปอื่น ซ่อนปุ่ม Google และ Facebook ทั้งคู่ แล้วบอกทางออก Facebook บน iPhone อาจใช้ได้ แต่ทางออกเดียวกันใช้ได้ทุกเครื่องและอธิบายง่ายกว่า
2. ไม่พาออกจาก LINE เองโดยอัตโนมัติ ให้คนกดเอง จนกว่าจะลองบนมือถือจริงแล้วว่าไม่ทำให้ใครค้าง
3. ลิงก์ที่แอปส่งไปทาง LINE (ชวนเข้าทีม และแชร์ผลการฝึก) ใส่ `openExternalBrowser=1` ให้เลย
