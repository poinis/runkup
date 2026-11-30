// ข้อมูลตัวอย่าง + helper ที่ test หลายไฟล์ใช้ร่วมกัน (ไม่มี describe/it ในไฟล์นี้)
import { api } from "./helpers";

export const validRegistration = {
  email: "oat@example.com",
  password: "correct-horse-battery",
  fullName: "โอ๊ต ทดสอบ",
  nickname: "โอ๊ต",
  birthDate: "1990-05-20",
  gender: "male",
  phone: "0812345678",
  province: "กรุงเทพมหานคร",
  handle: "oat",
  consent: true,
};

export type RunnerBody = {
  data: {
    runner: { runnerId: string; handle: string; fullName: string; nickname: string; province: string };
    token: string;
  };
};

export async function registerRunner(overrides: Partial<typeof validRegistration> = {}) {
  return api<RunnerBody>("POST", "/api/v1/auth/email/register", { ...validRegistration, ...overrides });
}

export const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

// Meetup ตัวอย่าง: นัดวิ่งสวนลุม 10 รอบ 17:00
export const lumpiniMeetup = {
  type: "meetup",
  title: "วิ่งสวนลุม 10 รอบ",
  description: "มาวิ่งกันเย็นนี้ ช้าเร็วไม่ว่ากัน",
  startsAt: "2030-01-15T10:00:00.000Z",
  locationName: "สวนลุมพินี ประตู 4",
  lat: 13.7308,
  lng: 100.5418,
  province: "กรุงเทพมหานคร",
  distanceM: 25000,
  registrationOpensAt: "2020-01-01T00:00:00.000Z", // เปิดรับอยู่แล้ว ณ ตอน test
  registrationClosesAt: "2030-01-15T09:00:00.000Z",
};

export type EventDto = {
  id: number;
  slug: string;
  type: string;
  title: string;
  status: string;
  locationName: string;
  province: string;
  distanceM: number;
  organizer: { handle: string; nickname: string };
};

export async function createMeetup(token: string, overrides: Partial<typeof lumpiniMeetup> = {}) {
  return api<{ data: { event: EventDto } }>("POST", "/api/v1/events", { ...lumpiniMeetup, ...overrides }, bearer(token));
}

export async function publish(token: string, id: number) {
  return api<{ data: { event: EventDto } }>("POST", `/api/v1/events/${id}/publish`, undefined, bearer(token));
}

// ---- Race helpers ----
export type Distance = { id: number; label: string; distanceM: number; price: number; quota: number; bibPrefix: string | null; bibStart: number; bibDigits: number };
export type Addon = { id: number; name: string; price: number };
export type RaceEvent = EventDto & {
  requiresPayment: boolean;
  organizerDetails: { orgName: string | null; bankName: string | null; bankAccount: string | null; bankAccountName: string | null; contactPhone: string | null };
  requiredPrivateFields: string[];
  paymentWindowHours: number;
  distances: Distance[];
  addons: Addon[];
};

export const raceBase = { ...lumpiniMeetup, type: "race", title: "Lumpini Night Run 2030" };
export const organizerDetails = { orgName: "Holiday Sport Creation", bankName: "กสิกรไทย", bankAccount: "1234567890", bankAccountName: "บจก. ฮอลิเดย์", contactPhone: "0812345678" };

export async function createRace(token: string, overrides: Record<string, unknown> = {}) {
  return api<{ data: { event: RaceEvent } }>("POST", "/api/v1/events", { ...raceBase, ...overrides }, bearer(token));
}

export async function setDistances(token: string, id: number, distances: Partial<Distance>[]) {
  return api<{ data: { distances: Distance[] } }>("PUT", `/api/v1/events/${id}/distances`, { distances }, bearer(token));
}
