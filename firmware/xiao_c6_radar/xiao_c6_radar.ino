// =====================================================================
// Quiet Health — Bedside Monitor Firmware v1.0
// Board:   XIAO ESP32-C6 (2.4GHz WiFi, onboard antenna)
// Radar:   Seeed MR60BHA2 (60GHz mmWave, heart rate + breath + distance)
//          UART on kit default pins D6/D7
// Thermal: GY-MCU90640 (32×24 IR array, UART mode 115200)
//          TX → D10, RX → D0 — DO NOT connect PS to GND
// Cloud:   HiveMQ Cloud TLS:8883 (MQTT), Cloudflare Worker (LINE Alert)
// Dashboard subscribes via WSS:8884 from /admin
// =====================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include "Seeed_Arduino_mmWave.h"
#include "config.h"

enum AlertState : uint8_t { ST_NORMAL = 0, ST_PENDING = 1, ST_ALERTING = 2 };
enum AlertEvent : uint8_t {
  EV_NONE = 0,
  EV_PENDING = 1,
  EV_ENTER = 2,
  EV_REPEAT = 3,
  EV_RECOVER = 4
};

struct Thresholds {
  float hr_min = 45;
  float hr_max = 120;
  float temp_min = 28;
  float temp_max = 38.5f;
  float breath_min = 8;
  float breath_max = 28;
  int verify_count = 5;
  int verify_sec = 10;
  int line_repeat_sec = 60;
  int enabled = 1;
  float hr_offset = 0;
  float temp_offset = 0;
  float breath_offset = 0;
  float radar_min_cm = 1;
  float heat_span_min = 2;
  float hot_cut = 30;
  int hot_min = 20;
};

struct AlertMachine {
  AlertState state = ST_NORMAL;
  uint16_t count = 0;
  uint32_t entered_ms = 0;
  uint32_t last_line_ms = 0;
  uint16_t line_n = 0;
  char reasons[160] = "";
};

struct AlertResult {
  AlertEvent event = EV_NONE;
  AlertState state = ST_NORMAL;
  uint16_t count = 0;
  uint32_t elapsed_sec = 0;
  uint16_t line_n = 0;
  bool send_line = false;
};

const char *stateName(AlertState s) {
  if (s == ST_PENDING) {
    return "PENDING";
  }
  if (s == ST_ALERTING) {
    return "ALERTING";
  }
  return "NORMAL";
}

const char *eventName(AlertEvent ev) {
  if (ev == EV_ENTER) {
    return "ENTER";
  }
  if (ev == EV_REPEAT) {
    return "REPEAT";
  }
  if (ev == EV_RECOVER) {
    return "RECOVER";
  }
  if (ev == EV_PENDING) {
    return "PENDING";
  }
  return "NONE";
}

bool jsonNum(const char *json, const char *key, float *out) {
  char pat[32];
  snprintf(pat, sizeof(pat), "\"%s\":", key);
  const char *p = strstr(json, pat);
  if (!p) {
    return false;
  }
  *out = static_cast<float>(atof(p + strlen(pat)));
  return true;
}

void applyConfigJson(const char *json, Thresholds *th) {
  float v;
  if (jsonNum(json, "hr_min", &v)) {
    th->hr_min = v;
  }
  if (jsonNum(json, "hr_max", &v)) {
    th->hr_max = v;
  }
  if (jsonNum(json, "temp_min", &v)) {
    th->temp_min = v;
  }
  if (jsonNum(json, "temp_max", &v)) {
    th->temp_max = v;
  }
  if (jsonNum(json, "breath_min", &v)) {
    th->breath_min = v;
  }
  if (jsonNum(json, "breath_max", &v)) {
    th->breath_max = v;
  }
  if (jsonNum(json, "verify_count", &v)) {
    th->verify_count = static_cast<int>(v);
  }
  if (jsonNum(json, "verify_sec", &v)) {
    th->verify_sec = static_cast<int>(v);
  }
  if (jsonNum(json, "line_repeat_sec", &v)) {
    th->line_repeat_sec = static_cast<int>(v);
  }
  const char *en = strstr(json, "\"enabled\":");
  if (en) {
    en += 10;
    while (*en == ' ') {
      en++;
    }
    if (*en == 't' || *en == 'T' || *en == '1') {
      th->enabled = 1;
    } else if (*en == 'f' || *en == 'F' || *en == '0') {
      th->enabled = 0;
    }
  }
  if (jsonNum(json, "hr_offset", &v)) {
    th->hr_offset = v;
  }
  if (jsonNum(json, "temp_offset", &v)) {
    th->temp_offset = v;
  }
  if (jsonNum(json, "breath_offset", &v)) {
    th->breath_offset = v;
  }
  if (jsonNum(json, "radar_min_cm", &v)) {
    th->radar_min_cm = v;
  }
  if (jsonNum(json, "heat_span_min", &v)) {
    th->heat_span_min = v;
  }
  if (jsonNum(json, "hot_cut", &v)) {
    th->hot_cut = v;
  }
  if (jsonNum(json, "hot_min", &v)) {
    th->hot_min = static_cast<int>(v);
  }
}

void resetMachine(AlertMachine *m) {
  m->state = ST_NORMAL;
  m->count = 0;
  m->entered_ms = 0;
  m->last_line_ms = 0;
  m->line_n = 0;
  m->reasons[0] = 0;
}

bool inTrigger(float hr, float br, float t_roi, int mlx_ok, int valid,
               const Thresholds &th, char *reasons, size_t reasons_len) {
  reasons[0] = 0;
  if (!th.enabled || !valid) {
    return false;
  }
  char chunk[80];
  if (hr < th.hr_min || hr > th.hr_max) {
    snprintf(chunk, sizeof(chunk), "HR %.0f (%.0f-%.0f)", hr, th.hr_min,
             th.hr_max);
    strncat(reasons, chunk, reasons_len - strlen(reasons) - 1);
  }
  if (mlx_ok && (t_roi < th.temp_min || t_roi > th.temp_max)) {
    if (reasons[0]) {
      strncat(reasons, " | ", reasons_len - strlen(reasons) - 1);
    }
    snprintf(chunk, sizeof(chunk), "T %.1f (%.1f-%.1f)", t_roi, th.temp_min,
             th.temp_max);
    strncat(reasons, chunk, reasons_len - strlen(reasons) - 1);
  }
  if (br < th.breath_min || br > th.breath_max) {
    if (reasons[0]) {
      strncat(reasons, " | ", reasons_len - strlen(reasons) - 1);
    }
    snprintf(chunk, sizeof(chunk), "BR %.0f (%.0f-%.0f)", br, th.breath_min,
             th.breath_max);
    strncat(reasons, chunk, reasons_len - strlen(reasons) - 1);
  }
  return reasons[0] != 0;
}

AlertResult stepAlert(AlertMachine *m, bool skip, bool trigger,
                      const char *reasons, const Thresholds &th, uint32_t now) {
  AlertResult r;
  r.state = m->state;
  r.count = m->count;
  if (skip) {
    return r;
  }
  if (!trigger) {
    if (m->state == ST_ALERTING) {
      r.event = EV_RECOVER;
      r.count = m->count;
      r.elapsed_sec = (now - m->entered_ms) / 1000;
      r.send_line = true;
      r.state = ST_NORMAL;
      resetMachine(m);
      return r;
    }
    if (m->state == ST_PENDING) {
      resetMachine(m);
    }
    r.state = m->state;
    r.count = m->count;
    return r;
  }
  strncpy(m->reasons, reasons, sizeof(m->reasons) - 1);
  m->reasons[sizeof(m->reasons) - 1] = 0;
  if (m->state == ST_NORMAL) {
    m->state = ST_PENDING;
    m->count = 1;
    m->entered_ms = now;
    r.event = EV_PENDING;
    r.state = m->state;
    r.count = m->count;
    return r;
  }
  m->count = static_cast<uint16_t>(m->count + 1);
  if (m->state == ST_PENDING) {
    const bool ok =
        m->count >= th.verify_count ||
        (now - m->entered_ms) >= static_cast<uint32_t>(th.verify_sec) * 1000;
    if (ok) {
      m->state = ST_ALERTING;
      m->last_line_ms = now;
      r.event = EV_ENTER;
      r.elapsed_sec = (now - m->entered_ms) / 1000;
      m->line_n = 1;
      r.line_n = 1;
      r.send_line = true;
    }
    r.state = m->state;
    r.count = m->count;
    return r;
  }
  const uint32_t repeat_ms = static_cast<uint32_t>(th.line_repeat_sec) * 1000;
  if (now - m->last_line_ms >= repeat_ms) {
    m->last_line_ms = now;
    r.event = EV_REPEAT;
    r.elapsed_sec = (now - m->entered_ms) / 1000;
    m->line_n = static_cast<uint16_t>(m->line_n + 1);
    r.line_n = m->line_n;
    r.send_line = true;
  }
  r.state = m->state;
  r.count = m->count;
  return r;
}

void formatAlertMessage(char *out, size_t n, AlertEvent ev, uint16_t count,
                        const char *reasons) {
  if (ev == EV_PENDING) {
    snprintf(out, n, "[%s] PENDING n=%u %s", DEVICE_ID, count, reasons);
  } else if (ev == EV_ENTER) {
    snprintf(out, n, "[%s] ALERTING n=%u | %s", DEVICE_ID, count, reasons);
  } else if (ev == EV_REPEAT) {
    snprintf(out, n, "[%s] still out n=%u | %s", DEVICE_ID, count, reasons);
  } else if (ev == EV_RECOVER) {
    snprintf(out, n, "[%s] recover after %u", DEVICE_ID, count);
  } else {
    out[0] = 0;
  }
}

#ifdef ESP32
# include <HardwareSerial.h>
HardwareSerial mmWaveSerial(0);
#else
# define mmWaveSerial Serial1
#endif

SEEED_MR60BHA2 mmWave;
HardwareSerial camSerial(1);
WiFiClientSecure wifiClient;
PubSubClient mqtt(wifiClient);
Thresholds thresholds;
AlertMachine alert_machine;

static const int CAM_RX_PIN = D10;
static const int CAM_TX_PIN = D0;
static const uint32_t CAM_BAUD = 115200;
static const uint32_t SEND_INTERVAL_MS = 500;
static const size_t CAM_FRAME_LEN = 1544;

char topic_vitals[64];
char topic_status[64];
char topic_config[64];
char topic_alert[64];
char pending_hook[480] = "";
uint32_t last_mqtt_try_ms = 0;
uint32_t last_wifi_try_ms = 0;

float last_heart_rate = 0;
float last_breath_rate = 0;
float last_distance_cm = 0;
float last_t_min = 0;
float last_t_max = 0;
float last_t_avg = 0;
float last_t_roi = 0;
int last_hot_n = 0;
float last_heat_span = 0;
int mlx_ok = 0;
uint32_t last_cam_ms = 0;
uint32_t last_send_ms = 0;
uint32_t last_cam_cmd_ms = 0;

uint8_t cam_buf[CAM_FRAME_LEN];
size_t cam_len = 0;

void camStartAuto() {
  const uint8_t freq[] = {0xA5, 0x25, 0x02, 0xCC};
  const uint8_t auto_out[] = {0xA5, 0x35, 0x02, 0xDC};
  camSerial.write(freq, sizeof(freq));
  delay(50);
  camSerial.write(auto_out, sizeof(auto_out));
}

int16_t le_i16(const uint8_t *p) {
  return static_cast<int16_t>(p[0] | (static_cast<uint16_t>(p[1]) << 8));
}

bool parseCamFrame(const uint8_t *d) {
  if (d[0] != 0x5A || d[1] != 0x5A || d[2] != 0x02 || d[3] != 0x06) {
    return false;
  }

  float t_min = 1000;
  float t_max = -1000;
  double t_sum = 0;
  double roi_sum = 0;
  int roi_n = 0;
  int hot_n = 0;

  for (int i = 0; i < 768; i++) {
    const float t = le_i16(d + 4 + i * 2) / 100.0f;
    t_sum += t;
    if (t < t_min) {
      t_min = t;
    }
    if (t > t_max) {
      t_max = t;
    }
    if (t >= thresholds.hot_cut) {
      hot_n++;
    }
    const int x = i % 32;
    const int y = i / 32;
    if (x >= 12 && x < 20 && y >= 8 && y < 16) {
      roi_sum += t;
      roi_n++;
    }
  }

  last_t_min = t_min;
  last_t_max = t_max;
  last_t_avg = static_cast<float>(t_sum / 768.0);
  last_t_roi = roi_n > 0 ? static_cast<float>(roi_sum / roi_n) : last_t_avg;
  last_hot_n = hot_n;
  last_heat_span = last_t_max - last_t_avg;
  mlx_ok = 1;
  last_cam_ms = millis();
  return true;
}

void pollCamera() {
  while (camSerial.available() > 0) {
    const uint8_t b = static_cast<uint8_t>(camSerial.read());
    if (cam_len == 0) {
      if (b != 0x5A) {
        continue;
      }
      cam_buf[cam_len++] = b;
      continue;
    }
    if (cam_len == 1) {
      if (b != 0x5A) {
        cam_len = (b == 0x5A) ? 1 : 0;
        if (cam_len == 1) {
          cam_buf[0] = 0x5A;
        }
        continue;
      }
    }
    if (cam_len < CAM_FRAME_LEN) {
      cam_buf[cam_len++] = b;
    }
    if (cam_len >= CAM_FRAME_LEN) {
      parseCamFrame(cam_buf);
      cam_len = 0;
    }
  }

  if (mlx_ok && (millis() - last_cam_ms > 3000)) {
    mlx_ok = 0;
  }
}

void enableOnboardAntenna() {
#ifdef WIFI_ENABLE
  pinMode(WIFI_ENABLE, OUTPUT);
  digitalWrite(WIFI_ENABLE, LOW);
  delay(100);
  pinMode(WIFI_ANT_CONFIG, OUTPUT);
  digitalWrite(WIFI_ANT_CONFIG, LOW);
#else
  pinMode(3, OUTPUT);
  digitalWrite(3, LOW);
  delay(100);
  pinMode(14, OUTPUT);
  digitalWrite(14, LOW);
#endif
  delay(50);
}

void scanWifiOnce() {
  Serial.println("WiFi scan (2.4GHz)...");
  const int n = WiFi.scanNetworks();
  bool found = false;
  for (int i = 0; i < n; i++) {
    const bool match = WiFi.SSID(i) == WIFI_SSID;
    found = found || match;
    Serial.printf("  %s%s ch=%d rssi=%d\n", WiFi.SSID(i).c_str(),
                  match ? " <<<" : "", WiFi.channel(i), WiFi.RSSI(i));
  }
  WiFi.scanDelete();
  if (n <= 0) {
    Serial.println("  no networks — check antenna / 2.4GHz radio");
  } else if (!found) {
    Serial.printf("  SSID '%s' not seen. Use a 2.4GHz name, not 5GHz.\n",
                  WIFI_SSID);
  }
}

void connectWifi(bool wait) {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  static bool rf_ready = false;
  static bool begin_called = false;
  if (!rf_ready) {
    enableOnboardAntenna();
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    rf_ready = true;
  }

  const int st = WiFi.status();
  const bool failed = st == WL_CONNECT_FAILED || st == WL_NO_SSID_AVAIL;
  const bool stale = begin_called && (millis() - last_wifi_try_ms > 30000);
  if (!begin_called || failed || stale) {
    if (begin_called) {
      WiFi.disconnect(true, true);
      delay(200);
    }
    last_wifi_try_ms = millis();
    begin_called = true;
    Serial.printf("WiFi connecting to %s (2.4GHz only)\n", WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }

  if (!wait) {
    return;
  }

  const uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 25000) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("WiFi IP %s\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.printf("WiFi not connected, status=%d\n", WiFi.status());
    WiFi.disconnect(true, true);
    delay(200);
    begin_called = false;
    scanWifiOnce();
  }
}

bool postHook(const char *body) {
  if (ALERT_HOOK_HOST[0] == '\0') {
    Serial.println("hook skipped (no ALERT_HOOK_HOST)");
    return false;
  }
  WiFiClientSecure c;
  c.setInsecure();
  c.setTimeout(15000);
  if (!c.connect(ALERT_HOOK_HOST, 443)) {
    Serial.println("hook connect fail");
    strncpy(pending_hook, body, sizeof(pending_hook) - 1);
    pending_hook[sizeof(pending_hook) - 1] = 0;
    return false;
  }
  c.print("POST ");
  c.print(ALERT_HOOK_PATH);
  c.print(" HTTP/1.1\r\nHost: ");
  c.print(ALERT_HOOK_HOST);
  c.print("\r\nContent-Type: application/json\r\nX-Alert-Key: ");
  c.print(ALERT_HOOK_KEY);
  c.print("\r\nContent-Length: ");
  c.print(static_cast<int>(strlen(body)));
  c.print("\r\nConnection: close\r\n\r\n");
  c.print(body);

  unsigned long start = millis();
  while (c.connected() && !c.available() && millis() - start < 8000) {
    delay(10);
  }
  char resp[360];
  size_t n = 0;
  while (c.available() && n + 1 < sizeof(resp)) {
    resp[n++] = static_cast<char>(c.read());
  }
  resp[n] = 0;
  c.stop();
  Serial.printf("hook %s\n", resp);
  pending_hook[0] = 0;
  return true;
}

void notifyHook(const char *event, const char *state, uint16_t count,
                uint32_t elapsed_sec, uint16_t line_n) {
  if (ALERT_HOOK_HOST[0] == '\0') {
    Serial.println("hook skipped (no ALERT_HOOK_HOST)");
    return;
  }
  const float hr = last_heart_rate > 0.0f
                       ? last_heart_rate + thresholds.hr_offset
                       : last_heart_rate;
  const float br = last_breath_rate > 0.0f
                       ? last_breath_rate + thresholds.breath_offset
                       : last_breath_rate;
  const float t_roi =
      mlx_ok ? last_t_roi + thresholds.temp_offset : last_t_roi;
  char body[480];
  snprintf(body, sizeof(body),
           "{\"device_id\":\"%s\",\"event\":\"%s\",\"state\":\"%s\","
           "\"hr\":%.1f,\"br\":%.1f,\"temp\":%.1f,\"mlx_ok\":%d,"
           "\"hr_min\":%.0f,\"hr_max\":%.0f,\"breath_min\":%.0f,"
           "\"breath_max\":%.0f,\"temp_min\":%.1f,\"temp_max\":%.1f,"
           "\"count\":%u,\"elapsed_sec\":%lu,\"line_n\":%u,\"wifi_rssi\":%d}",
           DEVICE_ID, event, state, hr, br, t_roi, mlx_ok, thresholds.hr_min,
           thresholds.hr_max, thresholds.breath_min, thresholds.breath_max,
           thresholds.temp_min, thresholds.temp_max, count,
           static_cast<unsigned long>(elapsed_sec), line_n, WiFi.RSSI());
  postHook(body);
}

void mqttCallback(char *topic, byte *payload, unsigned int length) {
  if (strcmp(topic, topic_config) != 0) {
    return;
  }
  char json[640];
  if (length >= sizeof(json)) {
    length = sizeof(json) - 1;
  }
  memcpy(json, payload, length);
  json[length] = 0;
  applyConfigJson(json, &thresholds);
  Serial.printf("config hr %.0f-%.0f br %.0f-%.0f heat %.1f/%d@%.0f en=%d\n",
                thresholds.hr_min, thresholds.hr_max, thresholds.breath_min,
                thresholds.breath_max, thresholds.heat_span_min,
                thresholds.hot_min, thresholds.hot_cut, thresholds.enabled);
}

void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) {
    return;
  }
  if (millis() - last_mqtt_try_ms < 4000) {
    return;
  }
  last_mqtt_try_ms = millis();
  wifiClient.setInsecure();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(1024);
  mqtt.setKeepAlive(20);
  mqtt.setSocketTimeout(15);
  mqtt.setCallback(mqttCallback);
  const bool ok =
      mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASSWORD, topic_status, 1, true,
                   "offline");
  if (ok) {
    mqtt.publish(topic_status, "online", true);
    mqtt.subscribe(topic_config, 1);
    Serial.printf("MQTT connected %s:%d\n", MQTT_HOST, MQTT_PORT);
    if (pending_hook[0]) {
      Serial.println("hook retry");
      postHook(pending_hook);
    }
    static bool line_hello = false;
    if (!line_hello) {
      line_hello = true;
      notifyHook("ONLINE", "ONLINE", 0, 0, 0);
    }
  } else {
    Serial.printf("MQTT fail rc=%d\n", mqtt.state());
  }
}

// Compact JSON array. device_id is the MQTT topic (health/{id}/vitals).
// [presence, distance_cm, heart_rate, breath_rate, valid, mlx_ok,
//  t_min, t_max, t_avg, t_roi, hot_n, heat_span]
void sendJson() {
  const int radar_ok = last_distance_cm > thresholds.radar_min_cm ? 1 : 0;
  const int heat_ok =
      mlx_ok && (last_heat_span >= thresholds.heat_span_min ||
                 last_hot_n >= thresholds.hot_min)
          ? 1
          : 0;
  const int presence = mlx_ok ? (radar_ok && heat_ok) : radar_ok;
  const int valid =
      (last_heart_rate > 0.0f && last_breath_rate > 0.0f) ? 1 : 0;
  const float hr = last_heart_rate > 0.0f
                       ? last_heart_rate + thresholds.hr_offset
                       : last_heart_rate;
  const float br = last_breath_rate > 0.0f
                       ? last_breath_rate + thresholds.breath_offset
                       : last_breath_rate;
  const float t_roi =
      mlx_ok ? last_t_roi + thresholds.temp_offset : last_t_roi;

  char line[128];
  snprintf(line, sizeof(line),
           "[%d,%.2f,%.2f,%.2f,%d,%d,%.2f,%.2f,%.2f,%.2f,%d,%.2f]",
           presence, last_distance_cm, hr, br, valid, mlx_ok, last_t_min,
           last_t_max, last_t_avg, t_roi, last_hot_n, last_heat_span);
  Serial.println(line);
  if (mqtt.connected()) {
    mqtt.publish(topic_vitals, line);
  }

  char reasons[160];
  const bool occupied = presence != 0;
  const bool skip = occupied && valid == 0;
  const bool trigger =
      occupied && valid &&
      inTrigger(hr, br, t_roi, mlx_ok, valid, thresholds, reasons,
                sizeof(reasons));
  const AlertResult ev =
      stepAlert(&alert_machine, skip, trigger, reasons, thresholds, millis());
  if (ev.event == EV_NONE) {
    return;
  }
  char msg[200];
  formatAlertMessage(msg, sizeof(msg), ev.event, ev.count,
                     ev.event == EV_RECOVER ? "" : alert_machine.reasons);
  Serial.println(msg);
  if (mqtt.connected()) {
    char alert_json[280];
    snprintf(alert_json, sizeof(alert_json),
             "{\"device_id\":\"%s\",\"state\":\"%s\",\"count\":%u,\"message\":\"%s\"}",
             DEVICE_ID, stateName(ev.state), ev.count, msg);
    mqtt.publish(topic_alert, alert_json);
  }
  if (ev.send_line) {
    notifyHook(eventName(ev.event), stateName(ev.state), ev.count,
               ev.elapsed_sec, ev.line_n);
  }
}

void setup() {
  Serial.begin(115200);
#ifdef LED_BUILTIN
  pinMode(LED_BUILTIN, OUTPUT);
#endif
  snprintf(topic_vitals, sizeof(topic_vitals), "health/%s/vitals", DEVICE_ID);
  snprintf(topic_status, sizeof(topic_status), "health/%s/status", DEVICE_ID);
  snprintf(topic_config, sizeof(topic_config), "health/%s/config", DEVICE_ID);
  snprintf(topic_alert, sizeof(topic_alert), "health/%s/alert", DEVICE_ID);

  mmWave.begin(&mmWaveSerial);

  camSerial.begin(CAM_BAUD, SERIAL_8N1, CAM_RX_PIN, CAM_TX_PIN);
  delay(200);
  camStartAuto();
  last_cam_cmd_ms = millis();

  connectWifi(true);
  connectMqtt();
  Serial.println("C6 radar + thermal UART + HiveMQ TLS + LINE on alert");
}

void loop() {
  if (mmWave.update(20)) {
    float heart_rate;
    if (mmWave.getHeartRate(heart_rate)) {
      last_heart_rate = heart_rate;
    }
    float breath_rate;
    if (mmWave.getBreathRate(breath_rate)) {
      last_breath_rate = breath_rate;
    }
    float distance;
    if (mmWave.getDistance(distance)) {
      last_distance_cm = distance;
    }
  }

  pollCamera();
  mqtt.loop();
  connectWifi(false);
  connectMqtt();

  if (millis() - last_cam_cmd_ms > 5000 && !mlx_ok) {
    last_cam_cmd_ms = millis();
    camStartAuto();
  }

  const uint32_t now = millis();
  if (now - last_send_ms >= SEND_INTERVAL_MS) {
    last_send_ms = now;
#ifdef LED_BUILTIN
    digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
#endif
    sendJson();
  }
}
