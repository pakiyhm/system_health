# Quiet Health v2.0 — Data Flow Architecture & System Diagram

> **Production URL:** `https://quiet-health.pakiyhm.workers.dev`  
> **Architecture Pattern:** Pure Raw Telemetry Edge + Single Central Cloud Brain (Cloudflare Worker + D1 + Workers AI)

---

## 1. Hardware Wiring Diagram & Official Board Reference

![Quiet Health v2.0 Hardware & Wiring Diagram](/Users/narongsak/.gemini/antigravity/brain/64f74bf2-6895-4dbf-859b-d52e0565c2a3/quiet_health_wiring_diagram_v2.png)

### Official XIAO ESP32-C6 Pinout Reference (Seeed Studio Wiki)
![XIAO ESP32-C6 Pinout](/Users/narongsak/.gemini/antigravity/brain/64f74bf2-6895-4dbf-859b-d52e0565c2a3/.user_uploaded/media_1796535766421_861a7b9a.jpg)

---

## 2. End-to-End System Architecture

```mermaid
flowchart LR
    subgraph HW["1. Hardware Edge (bed-01)"]
        R["Seeed MR60BHA2<br/>60GHz mmWave Radar<br/>(HR, BR, Dist, Motion, XY)"]
        IR["GY-MCU90640<br/>32x24 Thermal IR<br/>(t_min/max/avg/roi)"]
        MCU["XIAO ESP32-C6<br/>Pure Raw Reporter<br/>(4s Anti-Ghost Reset)"]
        UPS["5V UPS / Li-ion<br/>Battery Backup"]
        R -->|"UART D6/D7"| MCU
        IR -->|"UART D10/D0"| MCU
        UPS -->|"5V Power"| MCU
    end

    subgraph SIM["Virtual Test Device (bed-02)"]
        SIMUI["/simulator v2.0<br/>(Live Knobs + XY + 7d Seeder)"]
    end

    subgraph TRANS["2. Dual-Path Transport"]
        MQTT["HiveMQ Cloud MQTT<br/>(Non-Retained 500ms Stream)"]
        HTTPS["Direct HTTPS POST<br/>/api/bed/live (3s Keep-Alive)"]
    end

    subgraph CF["3. Cloudflare Worker — Single Central Brain"]
        INGEST["Telemetry Ingest &<br/>Single-Point Calibration"]
        AGG["1-Min Aggregator<br/>(HR/BR/Temp/Motion/XY)"]
        FSM["Smart Alert FSM<br/>(Verify Count + Cooldown)"]
        HIST["History API<br/>(1-7 Days + Auto-Downsample)"]
        AIENG["AI Sleep & Health Engine<br/>(Night 19:30-08:00 + XY/HR)"]
        WAI["Cloudflare Workers AI<br/>llama-3.1-8b-instruct-fast"]
        D1[("Cloudflare D1 SQLite<br/>quiet-health")]

        INGEST --> AGG
        INGEST --> FSM
        AGG --> D1
        FSM --> D1
        D1 --> HIST
        D1 --> AIENG
        AIENG <-->|"6.5s Timeout Guard"| WAI
    end

    subgraph UI["4. User & Caregiver Interfaces"]
        FAM["Family Dashboard (/)<br/>Live Vitals + 1-7d Chart"]
        ADM["Admin Console (/admin)<br/>Thresholds, Offsets, FSM Reset"]
        LINE["LINE OA + Rich Menu v3<br/>Push Alerts & AI Flex Cards"]
    end

    MCU --> MQTT
    MCU --> HTTPS
    SIMUI --> MQTT
    SIMUI --> HTTPS

    MQTT -->|"Sub-second Live UI"| FAM
    MQTT -->|"Sub-second Live UI"| ADM
    HTTPS --> INGEST

    HIST --> FAM
    INGEST -->|"Fallback Live Sync"| FAM
    D1 <--> ADM
    FSM -->|"LINE Push Alert"| LINE
    LINE <-->|"Async Webhook ctx.waitUntil"| AIENG
```

---

## 2. Raw Telemetry Payload Specification (15 Elements)

Both `bed-01` ([xiao_c6_radar.ino](file:///Users/narongsak/Desktop/system_health/firmware/xiao_c6_radar/xiao_c6_radar.ino)) and `bed-02` (`/simulator`) emit the exact same 15-element JSON array:

| Index | Field | Unit / Range | Source | Purpose |
| :---: | :--- | :--- | :--- | :--- |
| `0` | `presence` | `0` or `1` | MR60BHA2 | Confirmed target presence (5s hold window) |
| `1` | `distance_cm` | `cm` (`0–600`) | MR60BHA2 | Target distance (`40–150 cm` optimal vital zone) |
| `2` | `heart_rate` | `BPM` | MR60BHA2 | Raw uncalibrated heart rate |
| `3` | `breath_rate` | `breaths/min` | MR60BHA2 | Raw uncalibrated respiration rate |
| `4` | `valid` | `0` or `1` | MR60BHA2 | `1` only when `dist > 0`, `HR > 0`, `BR > 0` |
| `5` | `mlx_ok` | `0` or `1` | MLX90640 | Thermal frame health (4-byte header sync) |
| `6` | `t_min` | `°C` | MLX90640 | Frame minimum temperature |
| `7` | `t_max` | `°C` | MLX90640 | Frame maximum temperature |
| `8` | `t_avg` | `°C` | MLX90640 | Frame average temperature |
| `9` | `t_roi` | `°C` | MLX90640 | Center ROI body temperature (used for alerts) |
| `10` | `hot_n` | `pixels` | MLX90640 | Warm pixel count |
| `11` | `heat_span` | `°C` | MLX90640 | Thermal contrast (`t_max - t_min`) |
| `12` | `motion_score` | `0–100` | MR60BHA2 | Chest phase + Doppler + XY shift (`<=15` calm, `<=50` light, `>50` restless) |
| `13` | `x_cm` | `cm` (`-100..+100`) | MR60BHA2 | Target lateral position (AI sleep & edge analysis) |
| `14` | `y_cm` | `cm` (`0..600`) | MR60BHA2 | Target depth from sensor (AI vital-zone check) |

---

## 3. Real-Time Telemetry & Emergency Alert Flow

```mermaid
sequenceDiagram
    participant S as "XIAO ESP32-C6 (bed-01)"
    participant M as "HiveMQ MQTT"
    participant W as "Cloudflare Worker"
    participant DB as "Cloudflare D1"
    participant L as "LINE Messaging API"
    participant U as "Caregiver Phone"

    loop Every 500ms (MQTT) / 3000ms (HTTPS)
        S->>M: Publish raw [15] (retain=false)
        M-->>U: Live update on Family Dashboard (/)
        S->>W: POST /api/bed/live (raw [15])
        W->>DB: Load bed_configs (offsets & thresholds)
        W->>W: Apply hr_offset, breath_offset, temp_offset
        W->>DB: Upsert bed_live (live cache)
        opt Valid Occupied Sample (every 60s)
            W->>DB: INSERT vitals_history (HR/BR/Temp/Motion/XY)
        end
        W->>W: Evaluate Alert FSM (bed_fsm)
        alt Sustained Abnormal (verify_count & verify_sec met)
            W->>L: POST /v2/bot/message/push (Alert Text)
            L-->>U: Emergency LINE Notification
            W->>DB: INSERT alert_events (line_sent count)
        end
    end
```

---

## 4. Alert Finite State Machine (FSM)

```mermaid
stateDiagram-v2
    [*] --> ST_NORMAL
    ST_NORMAL --> ST_PENDING : "Abnormal reading (HR/BR/Temp out of range)"
    ST_PENDING --> ST_NORMAL : "Reading returns within normal range"
    ST_PENDING --> ST_ALERTING : "count >= verify_count AND elapsed >= verify_sec"
    ST_ALERTING --> ST_ALERTING : "Still abnormal & elapsed >= line_repeat_sec (Repeat Push)"
    ST_ALERTING --> ST_NORMAL : "Reading recovers OR device offline OR Admin Reset"
```

---

## 5. LINE OA AI Analysis & Sleep Timing Flow

```mermaid
sequenceDiagram
    participant U as "Caregiver (LINE OA)"
    participant L as "LINE Platform"
    participant W as "Cloudflare Worker"
    participant DB as "Cloudflare D1"
    participant AI as "Workers AI (Llama 3.1 8B Fast)"

    U->>L: Tap Rich Menu "วิเคราะห์ตอนนี้"
    L->>W: POST /webhook (cmd=ai_menu)
    W-->>L: 200 OK (<50ms via ctx.waitUntil)
    W->>L: Reply Quick Reply (เมื่อคืน / 24 ชม. / 3 วัน / 7 วัน / 3 ชม.)

    U->>L: Tap "🌙 เมื่อคืนนี้" (19:30 - 08:00)
    L->>W: POST /webhook (cmd=ai_run&range=night)
    W-->>L: 200 OK (<50ms via ctx.waitUntil)
    W->>L: Start Loading Animation (10s)
    W->>DB: Query vitals_history + alert_events + bed_configs
    W->>W: Compute Stats (HR/BR/Temp, Sleep Score, XY+HR, Bedtime/Wake/Hours)
    W->>AI: Summarize Thai report (max_tokens=180, 6.5s timeout guard)
    AI-->>W: Warm Thai Summary (~1.7s)
    W->>L: Reply Flex Card (Metrics + Night Timing Strip + AI Text + Live Link)
    Note over W,L: If Flex fails -> auto retry plain text -> Push fallback
    L-->>U: Display AI Health Flex Card
```

> [!IMPORTANT]
> **Night vs Multi-Day Window Separation**
> - **`🌙 เมื่อคืนนี้ (`night`)`**: Strictly `19:30 – 08:00` (UTC+7). Computes and displays **เริ่มนอน / ตื่นนอน / นอนรวม** on a dedicated Flex Card strip without mixing daytime naps.
> - **`🕒 24 ชม. / 📆 3 วัน / 📅 7 วัน / ⚡ 3 ชม.`**: Computes aggregate vitals, sleep quality score, XY-to-HR correlation (`หัวใจตอนนอนนิ่ง` vs `หัวใจตอนพลิกตัว`), and cumulative sleep hours.

---

## 6. Cloudflare D1 Database Schema

```mermaid
erDiagram
    bed_configs {
        TEXT bed_id PK
        INTEGER enabled
        REAL hr_min
        REAL hr_max
        REAL breath_min
        REAL breath_max
        REAL temp_min
        REAL temp_max
        REAL hr_offset
        REAL breath_offset
        REAL temp_offset
        INTEGER verify_count
        INTEGER verify_sec
        INTEGER line_repeat_sec
    }

    vitals_history {
        INTEGER id PK
        TEXT bed_id
        TEXT recorded_at
        REAL hr_avg
        REAL hr_min
        REAL hr_max
        REAL br_avg
        REAL temp_avg
        REAL motion_avg
        TEXT sleep_state
        REAL x_avg
        REAL y_avg
        REAL xy_shift
        INTEGER is_alert
    }

    bed_live {
        TEXT bed_id PK
        TEXT status
        TEXT vitals
        INTEGER updated_at
        TEXT sender_id
        INTEGER is_abnormal
    }

    bed_fsm {
        TEXT bed_id PK
        TEXT state
        INTEGER abnormal_count
        INTEGER entered_ms
        INTEGER last_line_ms
        TEXT last_reasons
    }

    alert_events {
        INTEGER id PK
        TEXT bed_id
        TEXT started_at
        TEXT resolved_at
        TEXT trigger_reason
        REAL peak_hr
        REAL peak_br
        REAL peak_temp
        INTEGER line_sent
    }

    users {
        TEXT user_id PK
        TEXT display_name
        TEXT picture_url
        INTEGER is_admin
    }

    subscriptions {
        TEXT user_id PK
        TEXT bed_id PK
        TEXT status
        TEXT nickname
    }

    users ||--o{ subscriptions : "binds"
    bed_configs ||--o{ subscriptions : "notifies"
    bed_configs ||--o{ vitals_history : "logs 1-min"
    bed_configs ||--o{ alert_events : "records"
    bed_configs ||--|| bed_live : "latest"
    bed_configs ||--|| bed_fsm : "tracks"
```

---

## 7. Key Codebase & Hardware Reference

| Component | Path | Role |
| :--- | :--- | :--- |
| **Firmware v2.0** | [xiao_c6_radar.ino](file:///Users/narongsak/Desktop/system_health/firmware/xiao_c6_radar/xiao_c6_radar.ino) | Raw 15-field reporter, 4s anti-ghost reset, XY + Motion capture |
| **Cloudflare Worker** | [index.js](file:///Users/narongsak/Desktop/system_health/cloudflare/src/index.js) | Central brain, D1 APIs, 1–7d chart `/`, `/simulator`, LINE OA + AI |
| **Admin Dashboard** | [index.html](file:///Users/narongsak/Desktop/system_health/cloudflare/dash/index.html) / [app.js](file:///Users/narongsak/Desktop/system_health/cloudflare/dash/app.js) | Per-bed thresholds, calibration offsets, presets, FSM inspector |
| **Terminal Monitor** | [monitor_realtime.py](file:///Users/narongsak/Desktop/system_health/scripts/monitor_realtime.py) | Zero-dependency live 15-field + raw JSON terminal monitor |
| **Battery & Wiring Guide** | [hardware_battery_and_raw_architecture.md](file:///Users/narongsak/.gemini/antigravity/brain/64f74bf2-6895-4dbf-859b-d52e0565c2a3/hardware_battery_and_raw_architecture.md) | 5V UPS battery backup diagram & hardware pinout |
