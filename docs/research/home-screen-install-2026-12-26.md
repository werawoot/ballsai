# เก็บเว็บไว้บนหน้าจอมือถือเหมือนแอป: ทำอะไรได้บ้างบน Android และ iPhone (26 ธ.ค. 2026)

ใช้ตัดสินใจเรื่อง `app/manifest.ts`, `lib/install-app.ts`, การ์ด "เก็บ DOENSAI ไว้บนหน้าจอ" ที่ `/today`
และหน้าเข้าสู่ระบบเมื่อเปิดจากไอคอน (ADR-017 ข้อ 18, T71)

## ข้อเท็จจริง

| เรื่อง | ผล | แหล่ง |
| --- | --- | --- |
| Chrome บน Android ต้องการอะไรจึงจะติดตั้งได้ | HTTPS และไฟล์ manifest ที่มีชื่อ, ไอคอน 192 และ 512 พิกเซล, `start_url`, `display` เป็น standalone; คนต้องแตะหน้าเว็บอย่างน้อย 1 ครั้งและอยู่นาน 30 วินาที; **ไม่ต้องมี service worker** | [web.dev](https://web.dev/articles/install-criteria), [MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) |
| ปุ่มติดตั้งของเราเอง (`beforeinstallprompt`) | Chrome และ Samsung Internet มี; Safari บน iPhone และ Firefox ไม่มี; ถามได้ครั้งเดียวต่อเหตุการณ์ และต้องมาจากการแตะของคน | [MDN browser-compat-data 8.1.14](https://www.npmjs.com/package/@mdn/browser-compat-data), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent/prompt) |
| iPhone | ต้องทำเอง: ปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม" ตั้งแต่ iOS 26 ทุกเว็บที่เพิ่มจะเปิดเป็นแอปอยู่แล้ว แม้ไม่มี manifest | [WebKit: Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), [Apple Support](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) |
| เบราว์เซอร์อื่นบน iPhone (Chrome, Edge, Firefox) | เพิ่มลงหน้าจอได้ตั้งแต่ iOS 16.4 ก่อนหน้านั้นทำได้เฉพาะ Safari การ์ดของเราจึงไม่ขึ้นในเบราว์เซอร์อื่นบนเครื่องที่เก่ากว่านั้น | [WebKit: Web Push for Web Apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| การเข้าสู่ระบบบน iPhone เมื่อเปิดจากไอคอน | ไอคอนมีที่เก็บข้อมูลแยกจาก Safari จึงต้องเข้าสู่ระบบใหม่ คำขอให้ iOS คัดลอก cookie มาให้ (แบบ macOS) ยังเป็นคำขออยู่เมื่อปี 2023 ไม่พบว่าทำแล้ว | [WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849), [WebKit bug 257786](https://bugs.webkit.org/show_bug.cgi?id=257786) |
| เข้าด้วย Google จากไอคอนบน iPhone | **ข้อมูลขัดกัน** บทความปี 2019 ว่าใช้ได้ตั้งแต่ iOS 12.2; มีรายงานหลังจากนั้นว่าเข้าสำเร็จในหน้าต่างอื่น แต่แอปบนหน้าจอไม่ได้รับ | [firt.dev](https://firt.dev/ios-12.2/), [Apple Developer Forums](https://developer.apple.com/forums/thread/649699) |
| จอไม่ดับระหว่างฝึก (wake lock) | บน iPhone ใช้ได้ใน Safari ตั้งแต่ 16.4 แต่ในแอปบนหน้าจอใช้ได้ตั้งแต่ **iOS 18.4** เครื่องเก่ากว่านั้นจอจะดับตามที่ตั้งไว้ | [MDN browser-compat-data 8.1.14](https://www.npmjs.com/package/@mdn/browser-compat-data) (`WakeLock.request`) |
| ไอคอนบน Android ถูกตัดเป็นรูปทรงของเครื่อง | ส่วนที่ไม่ถูกตัดแน่ ๆ คือวงกลมรัศมี 40% ของไอคอน ต้องส่งไอคอนแบบ "maskable" แยก ไม่อย่างนั้นเครื่องจะย่อแล้ววางบนพื้นขาว | [W3C Web Application Manifest](https://www.w3.org/TR/appmanifest/), [web.dev](https://web.dev/articles/maskable-icon) |

## สิ่งที่ยังไม่ได้ยืนยัน

- **ยังไม่ได้ลองบนมือถือจริงทั้ง Android และ iPhone** ที่ตรวจแล้วคือ Chromium รับไฟล์ manifest ว่าติดตั้งได้
  (`Page.getInstallabilityErrors` ใน `scripts/e2e/leave-and-install-flow.mjs`)
- อ่านจากผลค้นหาที่ยกข้อความจากหน้าเหล่านี้ ไม่ได้เปิดหน้าเต็ม เพราะเครือข่ายของเครื่องที่ใช้พัฒนาไม่อนุญาต
  ยกเว้นข้อมูลของ MDN ที่อ่านจากแพ็กเกจ npm โดยตรง
- ชื่อเมนูภาษาไทยบน iPhone ("เพิ่มไปยังหน้าจอโฮม") ยังไม่เห็นจากหน้าของ Apple ภาษาไทย ต้องดูจากเครื่องจริง

## ที่ตัดสินใจ

1. **ไม่ทำ service worker** (27 ธ.ค. 2026: มีแล้วหนึ่งตัว ใช้รับแจ้งเตือนอย่างเดียว ไม่เก็บหน้าเว็บ, ADR-017 ข้อ 21) ไม่จำเป็นต่อการติดตั้ง และเสี่ยงค้างหน้าเก่าไว้ในเครื่อง
2. **เปิดที่ `/profile` เหมือนตอนเข้าสู่ระบบเสร็จ** ทุกบทบาทจึงได้หน้าแรกของตัวเอง (โค้ช ผู้ปกครอง ผู้จัด เจ้าของสนาม) และนักกีฬาในโหมดฝึกถูกพาต่อไป `/today`
   ไม่ได้ตั้งเป็น `/today` เพราะต้องพาโค้ชออกจากหน้านั้น ซึ่งจะกระทบโค้ชที่กด "ไปฝึกวันนี้" จากหน้าแรกเพื่อฝึกเองด้วย
   **1 ม.ค. 2027 (เจ้าของสั่ง):** เปลี่ยนเป็น `/welcome` ซึ่งพาผู้ปกครอง โค้ช และนักกีฬาในโหมดฝึกไป `/today` คนอื่นไป `/profile` (`landingFor` ใน `lib/onboarding.ts`)
   ไอคอนที่ติดไว้ก่อนหน้านี้อาจยังเปิด `/profile` ซึ่งยังใช้ได้ จนกว่าจะเพิ่มไอคอนใหม่
3. **ไม่ให้เบราว์เซอร์เด้งถามเอง** การ์ดของเราขึ้นที่ `/today` เมื่อฝึกของวันนั้นเสร็จหรือเป็นวันพัก และเคยฝึกแล้วอย่างน้อย 1 ครั้ง
   ไม่ขึ้นข้างปุ่มเริ่มฝึก ปิดแล้วไม่ขึ้นอีกบนเครื่องนั้น
4. **เปิดจากไอคอนบน iPhone ให้เข้าสู่ระบบด้วยรหัสทางอีเมลอย่างเดียว** จนกว่าจะลองบนเครื่องจริงแล้วว่า Google กลับมาถึงแอปได้
   อีเมลเดิมเข้าบัญชีเดิมเสมอ จึงไม่มีใครติดค้าง
5. การแจ้งเตือนวันซ้อม (ส่วนที่เหลือของ T71) ยังไม่ทำ บน iPhone ต้องเก็บไว้บนหน้าจอก่อนจึงจะส่งได้ ข้อนี้จึงต้องมาก่อน
