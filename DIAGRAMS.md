# Quiet Health — แผนผังระบบและสถาปัตยกรรม (System Diagrams)

เอกสารนี้รวบรวมแผนผังระบบ (Architecture Diagrams), การไหลของข้อมูล (Data Flow), Finite State Machine, Database Schema และกระบวนการทำงานทั้งหมดของโปรเจกต์ Quiet Health

---

## 1. ภาพรวมสถาปัตยกรรมทั้งระบบ (System Architecture Overview)

```mermaid
graph TB
    subgraph BED["🛏️ อุปกรณ์ข้างเตียง (Bedside Device)"]
        RADAR["📡 Seeed MR60BHA2<br/>(60GHz mmWave Radar)<br/>HR / Breath / Distance"]
        THERMAL["🌡️ GY-MCU90640<br/>(32×24 IR Array)<br/>Thermal Camera"]
        MCU["⚡ XIAO ESP32-C6<br/>WiFi 2.4GHz"]

        RADAR -->|"UART (D6/D7)"| MCU
        THERMAL -->|"UART 115200 (D10/D0)"| MCU
    end

    subgraph CLOUD["☁️ Cloud Infrastructure"]
        HIVEMQ["🟢 HiveMQ Cloud<br/>(MQTT Broker)<br/>Port 8883 (TLS) / 8884 (WSS)"]
        
        subgraph CF["Cloudflare Edge"]
            WORKER["⚙️ Cloudflare Worker<br/>(src/index.js)"]
            D1[("🗄️ Cloudflare D1<br/>SQLite Database")]
            ASSETS["📁 Dashboard Static Assets<br/>(dash/index.html, app.js)"]
            WORKER <--> D1
            WORKER <--> ASSETS
        end

        subgraph LINE_PLATFORM["LINE Platform"]
            LINE_LOGIN["🔑 LINE Login (OAuth 2.1)"]
            LINE_BOT["🤖 LINE Messaging API<br/>(Push Message)"]
        end
    end

    subgraph USERS["👥 ผู้ใช้งาน"]
        ADMIN["👨‍⚕️ คนดูจอ (Admin/Caregiver)<br/>เปิดเว็บ /admin"]
        FAMILY["👨‍👩‍👧 คนที่บ้าน (Family)<br/>รับแจ้งเตือนผ่านแอป LINE"]
    end

    %% Data Paths
    MCU -->|"1. MQTT Publish (ทุก 500ms)<br/>health/{id}/vitals, status, alert"| HIVEMQ
    MCU -->|"2. HTTPS POST /alert<br/>(เมื่อค่าผิดเกณฑ์)"| WORKER

    HIVEMQ -->|"WSS Real-time Stream"| ADMIN
    ADMIN -->|"Publish config<br/>health/{id}/config"| HIVEMQ
    HIVEMQ -->|"ปรับเกณฑ์การวัด"| MCU

    ADMIN -->|"REST API /admin/api/*"| WORKER

    FAMILY -->|"ผูกเครื่อง (LINE Login)"| WORKER
    WORKER <--> LINE_LOGIN
    WORKER -->|"สั่ง Push ข้อความไทย"| LINE_BOT
    LINE_BOT -->|"ข้อความแจ้งเตือน"| FAMILY

    style BED fill:#1e293b,stroke:#3b82f6,color:#fff
    style CLOUD fill:#0f172a,stroke:#8b5cf6,color:#fff
    style USERS fill:#111827,stroke:#10b981,color:#fff
```

---

## 2. แผนภาพการไหลของข้อมูล (End-to-End Data Flow)

```mermaid
flowchart LR
    subgraph SENSOR["1. เซ็นเซอร์"]
        R["Radar 60GHz"]
        T["Thermal IR"]
    end

    subgraph MCU_LOGIC["2. ESP32-C6 Logic"]
        PARSE["ประมวลผลค่า<br/>HR, Breath, Temp"]
        EVAL{"ประเมินสถานะ<br/>Presence & Trigger"}
        ALERT_SM["Alert State Machine<br/>(Verify count/sec)"]
    end

    subgraph PATH_REALTIME["3. เส้นทาง Real-time (ทุก 500ms)"]
        MQ_PUB["MQTT Publish<br/>health/bed-01/vitals"]
        HIVEMQ["HiveMQ Broker"]
        DASH["Admin Dashboard<br/>(กราฟ/การ์ดสด)"]
    end

    subgraph PATH_ALERT["4. เส้นทางแจ้งเตือน (เมื่อผิดเกณฑ์)"]
        HOOK["HTTPS POST /alert"]
        WORKER["Worker Template Engine"]
        D1[("D1: หาผู้รับ")]
        LINE["LINE Push API"]
        USER["แอป LINE คนที่บ้าน"]
    end

    SENSOR --> PARSE --> EVAL
    PARSE --> MQ_PUB --> HIVEMQ --> DASH
    EVAL --> ALERT_SM
    ALERT_SM -->|"เมื่อยืนยันว่าผิดจริง<br/>(EV_ENTER / REPEAT / RECOVER)"| HOOK
    HOOK --> WORKER
    WORKER --> D1
    WORKER --> LINE --> USER
```

---

## 3. Firmware Alert State Machine (FSM ภายในชิป C6)

```mermaid
stateDiagram-v2
    [*] --> NORMAL : เริ่มต้นระบบ

    NORMAL --> PENDING : ค่าชีพจร/หายใจ/อุณหภูมิ หลุดเกณฑ์<br/>(count = 1, เริ่มจับเวลา)

    PENDING --> NORMAL : ค่ากลับมาปกติก่อนครบเวลา<br/>(ยกเลิก ไม่ส่ง LINE)

    PENDING --> ALERTING : ผิดต่อเนื่องครบ verify_count (5 ครั้ง)<br/>หรือเกิน verify_sec (10 วินาที)<br/>🔔 [ส่ง LINE ครั้งที่ 1: EV_ENTER]

    ALERTING --> ALERTING : ยังผิดต่อเนื่อง ทุกๆ line_repeat_sec (60 วินาที)<br/>🔁 [ส่ง LINE ซ้ำ: EV_REPEAT]

    ALERTING --> NORMAL : ค่ากลับมาอยู่ในเกณฑ์ปกติแล้ว<br/>✅ [ส่ง LINE แจ้งเตือนปกติ: EV_RECOVER]

    note right of NORMAL
        สถานะ: ปกติ / ว่าง
        ส่งเฉพาะข้อมูลสดทาง MQTT
    end note

    note right of PENDING
        สถานะ: กำลังตรวจ
        ยังไม่รบกวนคนทาง LINE
    end note

    note right of ALERTING
        สถานะ: แจ้งเตือน
        ยิง webhook เข้า Cloudflare Worker
    end note
```

---

## 4. อัลกอริทึมตรวจจับคนและอุณหภูมิ (Presence & Thermal Fusion)

```mermaid
flowchart TD
    START(["อ่านเซ็นเซอร์"]) --> RADAR_CHK{"ระยะ Radar > radar_min_cm ?"}
    
    RADAR_CHK -- ไม่ใช่ --> RADAR_OFF["radar_ok = 0"]
    RADAR_CHK -- ใช่ --> RADAR_ON["radar_ok = 1"]

    START --> CAM_CHK{"กล้อง IR ส่งข้อมูล<br/>ใน 3 วินาทีล่าสุด?"}
    CAM_CHK -- ไม่ใช่ --> MLX_OFF["mlx_ok = 0"]
    CAM_CHK -- ใช่ --> MLX_ON["mlx_ok = 1"]

    MLX_ON --> HEAT_CHK{"heat_span ≥ heat_span_min<br/>หรือ hot_n ≥ hot_min ?"}
    HEAT_CHK -- ใช่ --> HEAT_ON["heat_ok = 1"]
    HEAT_CHK -- ไม่ใช่ --> HEAT_OFF["heat_ok = 0"]

    RADAR_ON --> FUSION{"mlx_ok ทำงานหรือไม่?"}
    RADAR_OFF --> FUSION
    HEAT_ON --> FUSION
    HEAT_OFF --> FUSION
    MLX_OFF --> FUSION

    FUSION -- กล้องพร้อม --> RES_BOTH["presence = radar_ok AND heat_ok<br/>(ต้องตรวจพบทั้งคู่)"]
    FUSION -- ไม่มีกล้อง --> RES_RADAR["presence = radar_ok<br/>(ใช้เฉพาะเรดาร์)"]

    RES_BOTH --> FINAL["สถานะ: มีคน (Occupied) / เตียงว่าง (Empty)"]
    RES_RADAR --> FINAL
```

---

## 5. โครงสร้างฐานข้อมูล Cloudflare D1 (Database Schema)

```mermaid
erDiagram
    users ||--o{ subscriptions : "สมัครรับแจ้งเตือน"
    boards ||--o{ subscriptions : "มีผู้ติดตาม"

    users {
        TEXT user_id PK "LINE User ID (เช่น U1234...)"
        TEXT display_name "ชื่อโปรไฟล์ LINE"
        TEXT picture_url "URL รูปโปรไฟล์"
        INTEGER is_admin "สิทธิ์แอดมิน (0 หรือ 1)"
        TEXT created_at "วันเวลาที่ลงทะเบียน"
    }

    boards {
        TEXT bed_id PK "รหัสเครื่องเตียง (เช่น bed-01)"
        TEXT created_at "วันเวลาที่เพิ่มเข้าระบบ"
        TEXT created_by "ผู้เพิ่ม (admin)"
    }

    subscriptions {
        TEXT user_id FK "LINE User ID"
        TEXT bed_id FK "รหัสเตียงที่ผูก"
        TEXT created_at "วันเวลาที่ผูกเตียง"
    }

    settings {
        TEXT key PK "ชื่อการตั้งค่า เช่น line_templates"
        TEXT value "ข้อความ JSON เทมเพลตแจ้งเตือน"
    }
```

---

## 6. โครงสร้าง MQTT Topics & Payload

```mermaid
graph LR
    subgraph MQTT_BROKER["HiveMQ Cloud (TLS :8883 / WSS :8884)"]
        direction TB
        T1["health/{device_id}/vitals<br/>📊 ข้อมูลสดส่งทุก 500ms"]
        T2["health/{device_id}/status<br/>🔌 สถานะ online / offline (Retained/LWT)"]
        T3["health/{device_id}/alert<br/>🚨 เหตุการณ์ Alert ล่าสุด"]
        T4["health/{device_id}/config<br/>⚙️ อัปเดตเกณฑ์จาก Admin Dashboard"]
    end

    C6["ESP32-C6 (Device)"] -->|Publish| T1
    C6 -->|Publish| T2
    C6 -->|Publish| T3
    T4 -->|Subscribe| C6

    DASH["Admin Dashboard (/admin)"] -->|Subscribe| T1
    DASH -->|Subscribe| T2
    DASH -->|Subscribe| T3
    DASH -->|Publish| T4
```

---

## 7. แผนผังลำดับการทำงานฝั่งครอบครัว (Family LINE Binding Sequence)

```mermaid
sequenceDiagram
    autonumber
    actor User as 👨‍👩‍👧 คนที่บ้าน
    participant Web as Browser
    participant Worker as Cloudflare Worker
    participant LINE as LINE OAuth & API
    participant D1 as D1 Database

    User->>Web: 1. เปิดเว็บหน้าแรก (/)
    Web->>Worker: GET /
    Worker-->>Web: แสดงหน้าแรก + ปุ่ม "เข้าสู่ระบบด้วยไลน์"
    
    User->>Web: 2. กดปุ่ม Login
    Web->>Worker: GET /login
    Worker-->>Web: Redirect ไปยัง LINE Login OAuth 2.1
    Web->>LINE: ขอสิทธิ์ Profile + OpenID
    LINE-->>Web: ส่ง auth code กลับมา
    
    Web->>Worker: GET /callback?code=...
    Worker->>LINE: แลก code เป็น Access Token
    LINE-->>Worker: Token + Profile (userId, displayName)
    Worker->>D1: บันทึกข้อมูลลงตาราง `users`
    Worker-->>Web: ตั้ง Cookie (qh_uid) และเปิดหน้ากรอกรหัสเตียง

    User->>Web: 3. พิมพ์รหัสเครื่อง เช่น "bed-01" แล้วกดยืนยัน
    Web->>Worker: POST /bind (bed_id: "bed-01")
    Worker->>D1: ตรวจสอบ boards & บันทึกตาราง `subscriptions`
    Worker-->>Web: แสดงหน้า "ผูกเครื่องเรียบร้อย"
```
