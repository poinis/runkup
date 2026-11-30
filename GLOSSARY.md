# RunKup

แพลตฟอร์มงานวิ่ง: นักวิ่งมีบัญชีเดียวตลอดชีพที่เก็บประวัติการวิ่ง และใครก็เปิดรับสมัครงานวิ่งได้ ตั้งแต่งานทางการจนถึงนัดวิ่งเล่น

## Language

**Runner** (นักวิ่ง):
บุคคลที่มีบัญชี RunKup หนึ่งคนมีได้บัญชีเดียว
_Avoid_: user, member, participant

**Runner ID**:
รหัสประจำตัวถาวรของ Runner ที่ระบบออกให้และไม่เปลี่ยน (เช่น `RK-000123`) ใช้ผูกประวัติทั้งหมด ไม่ใช่เลขบัตรประชาชน
_Avoid_: member id, user id, BIB (BIB เป็นเลขเฉพาะงาน)

**Handle**:
ชื่อเรียกสั้นที่ Runner เลือกเองสำหรับ URL โปรไฟล์ (เช่น `@oat`) เปลี่ยนได้ ต่างจาก Runner ID ที่เปลี่ยนไม่ได้
_Avoid_: username

**Profile** (โปรไฟล์):
หน้าสาธารณะของ Runner แสดงสถิติรวมและประวัติการวิ่ง Runner เลือกซ่อนได้
_Avoid_: page, wall

**Organizer** (ผู้จัด):
Runner ที่สร้าง Event ผู้จัดไม่ใช่บัญชีแยก แต่เป็นบทบาทของ Runner คนหนึ่งต่อ Event หนึ่ง
_Avoid_: admin, host, owner

**Event** (งาน):
กิจกรรมวิ่งที่ Organizer เปิดให้ Runner สมัคร มีสามประเภท: Race, Virtual Run, Meetup
_Avoid_: race (ใช้เฉพาะประเภท), activity, campaign

**Race** (งานวิ่งทางการ):
Event ที่มีวันเวลา สถานที่ ระยะให้เลือก มีค่าสมัครและโควตา และมี BIB
_Avoid_: marathon (เป็นระยะไม่ใช่ประเภท), official event

**Virtual Run**:
Event ที่ Runner วิ่งที่ไหนก็ได้ในช่วงเวลาที่กำหนด แล้วส่งหลักฐานระยะทาง
_Avoid_: VR, online run

**Meetup** (นัดวิ่ง):
Event แบบเบาที่กำหนดเวลา สถานที่ และ Route แล้วเปิดให้มาวิ่งด้วยกัน มักไม่มีค่าสมัคร
_Avoid_: group run, social run, gathering

**Route** (เส้นทาง):
เส้นทางวิ่งบนแผนที่ที่ผูกกับ Event ระบุระยะทางและจำนวนรอบได้
_Avoid_: course, track, path

**Registration** (การสมัคร):
การที่ Runner หนึ่งคนสมัคร Event หนึ่งงานในระยะหนึ่ง มีสถานะตั้งแต่สมัคร รอยืนยันชำระเงิน จนถึงยืนยันแล้ว
_Avoid_: booking, ticket, order, sign-up

**Running Record** (ประวัติการวิ่ง):
รายการวิ่งหนึ่งครั้งในประวัติของ Runner ระบุงาน วันที่ ระยะ และเวลา มีสองแบบคือ Verified Record และ Self-reported Record
_Avoid_: activity, log, history item, result

**Verified Record**:
Running Record ที่เกิดจากระบบ RunKup เอง (สมัครและเข้าร่วม Event บน RunKup) หรือผ่านการยืนยันจาก Organizer
_Avoid_: official record, confirmed

**Self-reported Record**:
Running Record ที่ Runner เพิ่มเองจากงานนอก RunKup แสดงป้าย "ยังไม่ยืนยัน" ในโปรไฟล์
_Avoid_: manual record, imported record, unverified

## Race options

**Distance** (ระยะ):
ตัวเลือกระยะใน Race หนึ่งงาน (เช่น 5K, 10K) แต่ละระยะมีราคาและโควตาของตัวเอง
_Avoid_: category, race type, ticket type

**Quota** (โควตา):
จำนวนที่รับสูงสุดของ Distance หนึ่ง นับรวม Registration ที่ยังไม่หมดอายุ
_Avoid_: capacity, limit, slot

**Shirt Order Cutoff** (วันตัดยอดสั่งเสื้อ):
วันที่ Organizer สรุปยอดไซซ์เสื้อไปสั่งผลิต ก่อนวันนี้เลือกไซซ์ได้ไม่จำกัด หลังวันนี้เลือกได้เฉพาะไซซ์ที่ยังมี Shirt Stock
_Avoid_: deadline, order date, size lock

**Shirt Stock** (สต็อกเสื้อ):
จำนวนเสื้อคงเหลือต่อไซซ์ที่สมัครได้ กำหนดตั้งแต่เปิดรับสมัคร หรือกำหนดหลัง Shirt Order Cutoff
_Avoid_: inventory, size quota

**Add-on** (ตัวเลือกเสริม):
สินค้า/บริการเพิ่มเติมที่มีราคาซึ่ง Runner เลือกได้ตอนสมัคร Race เช่น เสื้อตัวเพิ่ม ค่าจัดส่ง
_Avoid_: extra, option, upsell

**Payment Slip** (สลิป):
หลักฐานการโอนเงินที่ Runner แนบหลังสมัคร Race ที่เก็บเงิน Organizer เป็นผู้ตรวจ
_Avoid_: receipt, proof, transfer image

**Staff** (ทีมงาน):
Runner ที่ Organizer เชิญมาช่วยงานหนึ่ง ทำได้เฉพาะเช็กอินและตรวจ Payment Slip
_Avoid_: volunteer, helper, admin

**RunKup Admin**:
ผู้ดูแลระบบระดับแพลตฟอร์ม อนุมัติ Race ที่เก็บเงินก่อนเผยแพร่
_Avoid_: superadmin, moderator

## Ops Room (ห้องควบคุมวันงาน — ADR-0005)

**Ops Room** (ห้องควบคุมวันงาน):
ชุดเครื่องมือวางแผนและคุมวันงานของ Event หนึ่ง: Route ต่อ Distance, Station, Crew, เช็กอินภาคสนาม, ห้องควบคุมสด Organizer เปิดใช้เองต่อ Event
_Avoid_: RunOps (ชื่อระบบแยกที่ ops.3210.run), backoffice, dashboard

**Station** (จุดประจำการ):
ตำแหน่งบนพื้นที่งานที่มีคนประจำ เช่น จุดน้ำ จุดแพทย์ จุดจราจร มีรหัสสั้น (W1, M1, 626) และรัศมีเช็กอิน
_Avoid_: point, checkpoint, aid station (ใช้คำไทย "จุดน้ำ" เป็นประเภทหนึ่งของ Station)

**Crew** (ทีมงานภาคสนาม):
คนที่ประจำ Station ในวันงาน (ตำรวจ แพทย์ ทีมเส้นทาง อาสาสมัคร) ไม่จำเป็นต้องมีบัญชี RunKup; ต่างจาก Staff ซึ่งเป็น Runner ที่ช่วยเช็กอินนักวิ่งและตรวจสลิป
_Avoid_: staff, volunteer (เมื่อหมายถึงทุกคน), worker

**Crew Team** (ฝ่าย):
กลุ่มของ Crew ในงานหนึ่ง เช่น ตำรวจ แพทย์ อาสาสมัคร กำหนดชื่อ/สี/ไอคอนเองต่องาน

**Assignment** (การมอบหมาย):
Crew หนึ่งคนประจำ Station หนึ่ง มีสถานะ ยังไม่มา → เช็กอิน → เช็กเอาต์

**Crew Check-in** (เช็กอินภาคสนาม):
Crew ยืนยันว่าถึง Station ด้วย GPS + รูปถ่าย; อยู่นอกรัศมี = รอ Controller ยืนยัน (ไม่ใช่การเช็กอินรับเบอร์ของนักวิ่ง)

**Controller** (ผู้ควบคุมวันงาน):
บทบาทต่อ Event ที่ดูห้องควบคุม ยืนยัน/เช็กอินแทน และรับแจ้งเหตุ แต่แก้แผนงานไม่ได้

**Volunteer** (อาสาสมัคร):
Runner ที่สมัครเป็น Crew ของ Event ผ่านบัญชี RunKup เลือกได้ 1–3 Station ตามที่ Organizer เปิดรับ

**Volunteer Team** (ทีมอาสา):
หน่วยอาสาแยกจาก Organizer (เช่น ทีม Montira) มีหัวหน้าทีม/ทีมงาน คลังอาสา และค่าตอบแทนของตัวเอง ผูกเข้า Event ด้วยรหัสเชิญ 6 ตัวที่ Organizer ออก — เมื่อผูกแล้วใบสมัครอาสาของ Event ไปที่ทีม Organizer เห็นแค่ชื่อ เบอร์ จุด สถานะ (ไม่เห็นบัญชี/ค่าตอบแทน/คะแนน/คลังของทีม)

**Volunteer Pool** (คลังอาสา):
รายชื่อ Volunteer ของ Organizer คนหนึ่ง (เจ้าของ = ผู้สร้าง Event) หรือของ Volunteer Team ใช้ข้ามทุก Event ของคนนั้น สถานะ pending → approved (รับเข้าคลังครั้งเดียว) หรือ rejected (สมัคร Event ของ Organizer นี้ไม่ได้) · อนุมัติอัตโนมัติใช้กับคนในคลังเท่านั้น · แท็ก/หมายเหตุ Volunteer ไม่เห็น

**Incident** (เหตุการณ์):
เรื่องที่ Crew แจ้งจากหน้าเช็กอิน (บาดเจ็บ จราจร ของหมด ฯลฯ) พร้อมพิกัด/รูป Controller รับเรื่องและปิด
