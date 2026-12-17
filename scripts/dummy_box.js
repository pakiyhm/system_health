#!/usr/bin/env node
/**
 * Passive Health - Bed Sensor Simulator (Dummy Box)
 * Simulates an ESP32 C6 Radar + MLX90640 thermal sensor box.
 * 
 * Usage:
 *   node scripts/dummy_box.js [bed_id]
 * Example:
 *   node scripts/dummy_box.js bed-02
 */

let mqtt;
try {
  mqtt = require("mqtt");
} catch (e) {
  try {
    mqtt = require(__dirname + "/node_modules/mqtt");
  } catch (e2) {
    console.error("❌ ไม่พบโมดูล mqtt กรุณารัน 'npm install' ในโฟลเดอร์ scripts");
    process.exit(1);
  }
}

const BED_ID = (process.argv[2] || "bed-02").trim();
const MQTT_HOST = "mqtts://72095e8a202b4e21bfcd8cca30e39b60.s1.eu.hivemq.cloud:8883";
const MQTT_USER = "bed_1";
const MQTT_PASS = "12345678";

console.log("==========================================");
console.log(`🤖 Passive Health - Bed Sensor Simulator`);
console.log(`📦 Simulating Bed: [${BED_ID}]`);
console.log(`🌐 MQTT Broker: ${MQTT_HOST}`);
console.log("==========================================");
console.log("คีย์ลัดสั่งงานใน Terminal:");
console.log("  [n] = โหมดปกติ (มีคนนอน ชีพจรปกติ 72 BPM)");
console.log("  [a] = โหมดผิดปกติ/แจ้งเตือน (หัวใจเต้นเร็ว 135 BPM)");
console.log("  [e] = เตียงว่าง (ไม่มีคนอยู่)");
console.log("  [q] = ปิดโปรแกรมจำลอง");
console.log("------------------------------------------");

let mode = "normal"; // "normal" | "alert" | "empty"
let step = 0;

const client = mqtt.connect(MQTT_HOST, {
  username: MQTT_USER,
  password: MQTT_PASS,
  clientId: `sim-${BED_ID}-${Math.random().toString(16).slice(2, 8)}`,
  clean: true,
  reconnectPeriod: 3000,
});

const topicVitals = `health/${BED_ID}/vitals`;
const topicStatus = `health/${BED_ID}/status`;
const topicConfig = `health/${BED_ID}/config`;
const topicAlert  = `health/${BED_ID}/alert`;

client.on("connect", () => {
  console.log(`✅ เชื่อมต่อ MQTT สำเร็จ! กำลังส่งข้อมูลจำลองเตียง ${BED_ID}...`);
  client.publish(topicStatus, "online", { retain: true });
  client.subscribe(topicConfig);

  setInterval(sendTick, 1000);
});

client.on("message", (topic, payload) => {
  if (topic === topicConfig) {
    try {
      const cfg = JSON.parse(payload.toString());
      console.log(`\n📥 ได้รับ Config จาก Cloud:`, cfg);
    } catch (e) {}
  }
});

function sendTick() {
  step++;
  let presence = 1;
  let hr = 72;
  let br = 16;
  let temp = 36.6;
  let dist = 60.0;
  let valid = 1;
  let mlxOk = 1;

  if (mode === "empty") {
    presence = 0;
    hr = 0;
    br = 0;
    temp = 28.5;
    dist = 0;
    valid = 0;
  } else if (mode === "alert") {
    presence = 1;
    hr = Math.round(132 + Math.random() * 6);
    br = Math.round(26 + Math.random() * 3);
    temp = Number((39.1 + Math.random() * 0.4).toFixed(1));
    dist = 60.5;
  } else {
    // Normal mode with natural breathing wave
    hr = Math.round(72 + Math.sin(step * 0.1) * 3 + (Math.random() - 0.5) * 2);
    br = Math.round(16 + Math.sin(step * 0.08) * 1.5 + (Math.random() - 0.5));
    temp = Number((36.5 + Math.sin(step * 0.03) * 0.2).toFixed(1));
    dist = Number((61.5 + Math.random()).toFixed(1));
  }

  // [presence, distance_cm, hr, br, valid, mlx_ok, t_min, t_max, t_avg, t_roi, hot_n, heat_span]
  const data = [
    presence,
    dist,
    hr,
    br,
    valid,
    mlxOk,
    31.5,
    Number((temp + 0.8).toFixed(1)),
    35.2,
    temp,
    presence ? 45 : 0,
    presence ? 3.5 : 0.5
  ];

  const payload = JSON.stringify(data);
  client.publish(topicVitals, payload);

  const statusSymbol = mode === "alert" ? "🚨 ALERT" : mode === "empty" ? "🛏️ EMPTY" : "🛌 NORMAL";
  process.stdout.write(`\r[${new Date().toLocaleTimeString()}] ${statusSymbol} | HR: ${hr || "—"} BPM | BR: ${br || "—"} | Temp: ${temp}°C | Bed: ${BED_ID}  `);
}

// Terminal interactive keys
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (key) => {
    if (key === "\u0003" || key === "q" || key === "Q") {
      console.log("\n👋 กำลังปิดเครื่องจำลอง...");
      client.publish(topicStatus, "offline", () => {
        client.end();
        process.exit(0);
      });
    } else if (key === "a" || key === "A") {
      mode = "alert";
      console.log("\n⚠️ สลับเป็นโหมด ALERT (ชีพจรเต้นเร็ว)");
    } else if (key === "n" || key === "N") {
      mode = "normal";
      console.log("\n✅ สลับเป็นโหมด NORMAL (ปกติ)");
    } else if (key === "e" || key === "E") {
      mode = "empty";
      console.log("\n🛏️ สลับเป็นโหมด EMPTY (เตียงว่าง)");
    }
  });
}
