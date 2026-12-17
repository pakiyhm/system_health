#!/usr/bin/env python3
"""
Passive Health v2.0 — Full Real-time Telemetry Monitor (All 15 fields + Raw JSON)
Usage:
  python3 scripts/monitor_realtime.py            # default: bed-01
  python3 scripts/monitor_realtime.py bed-02     # monitor simulator bed-02
  python3 scripts/monitor_realtime.py bed-01 0.5 # custom poll interval (seconds)
"""
import json
import sys
import time
import urllib.request
from datetime import datetime

API_BASE = "https://quiet-health.pakiyhm.workers.dev"

def fetch_live(bed_id: str):
    url = f"{API_BASE}/api/bed/live?bed_id={bed_id}&_t={int(time.time() * 1000)}"
    req = urllib.request.Request(
        url,
        headers={"user-agent": "PassiveHealth-Monitor/2.0", "cache-control": "no-cache"},
    )
    with urllib.request.urlopen(req, timeout=8) as r:
        return json.loads(r.read().decode("utf-8"))

def sleep_label(motion: float) -> str:
    if motion <= 15:
        return "หลับนิ่ง"
    if motion <= 50:
        return "พลิกตัว"
    return "กระสับกระส่าย"

def main():
    args = [a for a in sys.argv[1:] if a != "--once"]
    once = "--once" in sys.argv[1:]
    bed_id = args[0] if len(args) >= 1 else "bed-01"
    interval = float(args[1]) if len(args) >= 2 else 1.0

    print(f"📡 Passive Health Full Telemetry Monitor | เตียง: {bed_id} | ทุก {interval}s (กด Ctrl+C เพื่อหยุด)")
    print("=" * 115)

    last_status = None
    last_updated = None
    seq = 0

    try:
        while True:
            now_str = datetime.now().strftime("%H:%M:%S")
            try:
                data = fetch_live(bed_id)
                status = data.get("status", "offline")
                vitals = data.get("vitals")
                sender = data.get("sender_id") or "-"
                packet_key = f"{data.get('updated_at') or data.get('timestamp') or ''}|{json.dumps(vitals)}"

                if status != last_status:
                    icon = "🟢" if status == "online" else "🔌"
                    print(f"[{now_str}] {icon} Status: {status} | sender={sender}", flush=True)
                    last_status = status

                if status == "online" and isinstance(vitals, list) and len(vitals) >= 10:
                    if packet_key != last_updated or once:
                        last_updated = packet_key
                        seq += 1
                        pr = int(vitals[0] or 0)
                        dist = float(vitals[1] or 0)
                        hr = float(vitals[2] or 0)
                        br = float(vitals[3] or 0)
                        valid = int(vitals[4] or 0)
                        mlx_ok = int(vitals[5] or 0)
                        t_min = float(vitals[6] or 0)
                        t_max = float(vitals[7] or 0)
                        t_avg = float(vitals[8] or 0)
                        t_roi = float(vitals[9] or 0)
                        hot_n = int(vitals[10] or 0) if len(vitals) > 10 else 0
                        heat_span = float(vitals[11] or 0) if len(vitals) > 11 else 0.0
                        motion = float(vitals[12] or 0) if len(vitals) > 12 else 0.0
                        x_cm = float(vitals[13] or 0) if len(vitals) > 13 else 0.0
                        y_cm = float(vitals[14] or 0) if len(vitals) > 14 else 0.0

                        occ_str = "🛌 มีคนอยู่" if (pr > 0 and valid > 0) else "🛏️ เตียงว่าง"
                        sig_str = "✅ valid=1" if valid else "⏳ valid=0"
                        ir_str = "✅ mlx_ok=1" if mlx_ok else "❌ mlx_ok=0"

                        print(
                            f"[{now_str}] #{seq:04d} | {occ_str} (pr={pr}, {sig_str}) | sender={sender}\n"
                            f"   Radar  : dist={dist:.2f} cm | HR={hr:.2f} BPM | BR={br:.2f} /น. | "
                            f"motion={motion:.1f} ({sleep_label(motion)}) | X={x_cm:+.1f} cm, Y={y_cm:.1f} cm\n"
                            f"   Thermal: {ir_str} | t_min={t_min:.2f}°C | t_max={t_max:.2f}°C | "
                            f"t_avg={t_avg:.2f}°C | t_roi={t_roi:.2f}°C | hot_n={hot_n} px | heat_span={heat_span:.2f}°C\n"
                            f"   RAW[{len(vitals)}] : {json.dumps(vitals)}",
                            flush=True,
                        )
                elif status == "offline" and once:
                    print(f"[{now_str}] ⚪ ยังไม่มีสัญญาณจาก {bed_id} | RAW: {json.dumps(data, ensure_ascii=False)}")
            except Exception as e:
                print(f"[{now_str}] ⚠️ ดึงข้อมูลไม่สำเร็จ: {e}", flush=True)

            if once:
                break
            time.sleep(interval)
    except KeyboardInterrupt:
        print("\n👋 หยุดการมอนิเตอร์แล้วครับ")

if __name__ == "__main__":
    main()
