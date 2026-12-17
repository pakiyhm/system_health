# Passive Health

ระบบเฝ้าเตียง (เรดาร์ + กล้องความร้อน) ส่งไลน์เมื่อค่าผิดเกณฑ์ **ไม่ใช่เครื่องมือแพทย์**

คนที่ไม่รู้เรื่องเทคนิค ให้อ่าน **[คู่มือ.md](คู่มือ.md)** หรือเปิด [วิธีใช้](https://quiet-health.pakiyhm.workers.dev/help)

- คนที่บ้านผูกไลน์: https://quiet-health.pakiyhm.workers.dev/
- คนดูจอ (รหัสผ่าน): https://quiet-health.pakiyhm.workers.dev/admin

เครื่องแรกใช้รหัส `bed-01` เตียงถัดไปเปลี่ยนแค่ `DEVICE_ID`

---

## สำหรับช่าง

ลำดับที่ใช้งานได้:

1. แฟลช C6 ให้ Serial 115200 ขึ้น `MQTT connected`
2. เปิด `/admin` รอรหัสโผล่ที่แถบเครื่องใหม่ แล้วกดเพิ่ม (พิมพ์รหัสที่จอยังไม่เห็นจะถูกปฏิเสธ)
3. คนที่บ้านแอด OA เปิด `/` ล็อกอินไลน์ กรอกรหัสเดียวกัน

```text
C6 --MQTT TLS 8883--> HiveMQ --WSS 8884--> /admin
C6 --HTTPS POST /alert--> Cloudflare Worker --> LINE (คนที่ผูกใน D1 เท่านั้น)
```

- MQTT = ค่าสด + เกณฑ์บนเครื่อง Worker **ไม่ได้** subscribe MQTT
- `/alert` = ไลน์ Worker แต่งข้อความไทย แก้ได้ที่ปุ่มข้อความไลน์ในจอแอดมิน
- `bed_1` = user HiveMQ (ใช้ร่วม) `bed-01` = รหัสเครื่อง
- การ์ด **ไม่มีสัญญาณ** = เครื่องที่เตียง ป้ายมุมบน **เชื่อมต่อแล้ว** = จอคุยกับ HiveMQ ได้

รายละเอียดแฟลช: [`firmware/xiao_c6_radar/README.md`](firmware/xiao_c6_radar/README.md)  
Worker / secret: [`cloudflare/README.md`](cloudflare/README.md)

อย่าใส่รหัสลับในแชทหรือใน git
