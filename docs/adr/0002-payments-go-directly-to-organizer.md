# เงินค่าสมัครโอนตรงเข้าผู้จัด RunKup ไม่ถือเงิน

เฟสแรกไม่ต่อ payment gateway: Runner โอนเข้าบัญชีธนาคารของ Organizer แล้วแนบ Payment Slip ให้ Organizer/Staff ตรวจ RunKup ไม่แตะเงิน จึงไม่ต้องมีระบบ payout, ใบกำกับภาษี, หรือขออนุมัติบัญชี gateway ก่อนเปิดใช้ แลกกับการที่ Race เก็บเงินต้องให้ RunKup Admin อนุมัติก่อนเผยแพร่เพื่อกันงานหลอก ออกแบบ `registrations.payment_*` ให้เพิ่ม gateway (Omise/2C2P) ทีหลังได้โดยไม่เปลี่ยน flow สถานะ
