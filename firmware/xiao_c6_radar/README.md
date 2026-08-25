# XIAO ESP32-C6 — radar + GY-MCU90640 (UART)

เรดาร์ MR60BHA2 บน UART ของ kit (D6/D7)  
กล้องร้อนโหมด **UART** บน D0/D10 — ไม่ใช้ SDA/SCL และ**ห้ามต่อขา PS ลง GND**

## สายกล้อง


| กล้อง | XIAO C6 |
| --- | --- |
| VIN | 3.3V |
| GND | GND |
| TX | **D10** |
| RX | **D0** |

อย่าต่อ SDA, SCL, SET, PS, NC

## Arduino IDE

- บอร์ด: **XIAO ESP32C6**
- ไลบรารี: Seeed-mmWave-library + **PubSubClient**
- แก้ `config.h`: WiFi, HiveMQ, `DEVICE_ID`, `ALERT_HOOK_HOST`, `ALERT_HOOK_KEY`
- บอร์ดไม่ยิง LINE ตรงแล้ว ตอน Alert ยิง HTTPS ข้อเท็จจริงไป Cloudflare Worker `/alert` ให้ Worker แต่งข้อความ
- แฟลชให้ขึ้น MQTT ก่อน แล้วแอดมินค่อย Add จาก `/admin`
- Admin dashboard: `https://quiet-health.pakiyhm.workers.dev/admin`

Serial Monitor 115200

ผ่านเมื่อมี `MQTT connected` และ vitals เป็น array:

```text
[presence, distance_cm, heart_rate, breath_rate, valid, mlx_ok, t_min, t_max, t_avg, t_roi, hot_n, heat_span]
```

ตอน Alert ควรเห็น `hook HTTP/1.1 200` ไม่ใช่ `hook skipped`

ถ้า `mlx_ok` เป็น 0 นานๆ: สลับ TX/RX, เช็ก GND ร่วม, และว่าไม่ได้ต่อ PS ลง GND
