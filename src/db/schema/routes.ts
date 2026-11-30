import { sql } from "drizzle-orm";
import { integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { events } from "./events";
import { distances } from "./race";

// Route: เส้นทางวิ่ง เก็บเป็นพิกัด [lng, lat][] แบบ GeoJSON LineString
// distance_id ว่าง = เส้นทางทั้งงาน (หน้าสาธารณะ/Meetup, 0..1 ต่องาน) · มีค่า = เส้นทางของระยะนั้น (Ops Room, ADR-0005)
export const routes = pgTable(
  "routes",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    distanceId: integer("distance_id").references(() => distances.id, { onDelete: "cascade" }),
    coordinates: jsonb("coordinates").$type<[number, number][]>().notNull(),
    distanceM: integer("distance_m").notNull(), // ต่อรอบ
    laps: integer("laps").notNull().default(1),
    source: text("source").notNull(), // draw | gpx | kml | event (คัดลอกจากเส้นทางทั้งงาน)
    name: text("name"),
    // ชื่อถนนจาก OpenStreetMap ตามแนวเส้นทาง (ใช้บรรยายทางเลี้ยว) — เส้นทางถูกแทนที่ทั้งแถวเมื่อแก้ ค่านี้จึงตรงกับพิกัดเสมอ
    roadWays: jsonb("road_ways").$type<{ name: string; coords: [number, number][] }[]>(),
    roadWaysAt: timestamp("road_ways_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // เส้นทางทั้งงาน 0..1 ต่องาน + เส้นทางต่อระยะ 0..1 ต่อระยะ
  (t) => [uniqueIndex("routes_event_uq").on(t.eventId).where(sql`${t.distanceId} is null`), uniqueIndex("routes_event_distance_uq").on(t.eventId, t.distanceId)],
);
