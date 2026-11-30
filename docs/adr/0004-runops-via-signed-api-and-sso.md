# เชื่อม RunOps ผ่าน API ที่เซ็นด้วย secret ร่วม + SSO ไม่รวมเป็นระบบเดียว

**สถานะ: ถูกแทนที่ด้วย ADR-0005 (2026-11-03)** — ถอดการ์ด/route/service ฝั่ง RunKup แล้ว (ops-room ticket 12); endpoint ฝั่ง RunOps (`runkup.js`) ยังอยู่แต่ไม่มีผู้เรียก, คอลัมน์ `events.runops_event_id` คงไว้

Race เก็บเงินที่แอดมินอนุมัติแล้ว ให้ผู้จัดได้ "ห้องควบคุมวันงาน" ใน RunOps (ops.3210.run) โดย RunKup เป็นเจ้าของข้อมูลงาน/ผู้สมัคร และ RunOps เป็นเจ้าของข้อมูลปฏิบัติการ (จุด ทีมงานภาคสนาม เช็กอิน GPS เหตุการณ์) สองระบบคงแยกกัน เพราะ RunOps ขายเป็นผลิตภัณฑ์แยก มีบริษัท/บัญชี/ทีมอาสาของตัวเอง และรันบน stack คนละแบบ (Node + node:sqlite)

- **ซิงก์ (server-to-server):** RunKup `POST {RUNOPS_INTERNAL_URL}/api/integrations/runkup/sync` ภายในเครื่อง Oracle เดียวกัน body JSON เซ็น HMAC-SHA256 ด้วย `RUNOPS_SHARED_SECRET` + timestamp (ต่างเกิน 5 นาที = ปฏิเสธ) RunOps upsert บริษัท (หนึ่งบริษัทต่อผู้สร้างงานใน RunKup) และงาน (คีย์ `runkup:<eventId>`) ส่งชื่อ วันที่ สถานที่ ระยะ จำนวนนักวิ่ง (โควตาต่อระยะ) และเส้นทาง
- **เส้นทางส่งครั้งเดียว:** RunKup มี Route เดียวต่องาน ใส่ให้ระยะที่ยาวใกล้เคียงที่สุดเฉพาะเมื่อระยะนั้นยังไม่มีเส้นทางใน RunOps ผู้จัดแก้ใน RunOps แล้วจะไม่ถูกทับ
- **SSO:** RunKup ออก token อายุ 2 นาที (HMAC เดียวกัน + nonce ใช้ครั้งเดียว) แล้วพาเบราว์เซอร์ไป `https://ops.3210.run/sso/runkup?t=…` RunOps สร้าง/ใช้บัญชีที่ผูก `runkup:<runnerId>` ในบริษัทนั้น ผู้จัด = owner, staff ของงาน = บทบาท controller แล้วตั้ง cookie เข้าระบบ
- **โควตา:** งานที่มาจาก RunKup (`events.source='runkup'`) ไม่นับโควตาบริษัทใน RunOps เพราะผู้จัดจ่ายผ่าน Race ใน RunKup แล้ว

ทางเลือกที่ไม่เอา: รวม RunOps เข้า RunKup (เขียนใหม่ใน Next/Postgres ทิ้งระบบที่ใช้งานจริงแล้ว และ RunOps ขายแยกไม่ได้), ให้ผู้จัดสมัครบัญชี RunOps เอง (ต้องกรอกงานซ้ำสองที่และจำรหัสสองชุด)

ผลที่ตามมา: ลบ staff ใน RunKup ไม่ได้ปิดบัญชีใน RunOps ทันที (cookie RunOps อายุ 7 วัน) ต้องปิดใน RunOps เอง; แก้ชื่อ/วันที่งานใน RunKup จะไปถึง RunOps เมื่อมีคนกดเปิดห้องควบคุมครั้งถัดไป
