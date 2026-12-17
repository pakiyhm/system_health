// =====================================================================
// Passive Health — Bedside Pure Raw Telemetry Firmware v2.0
// Architecture: Sensor = Pure Raw Data Reporter | Cloudflare = Brain
//
// Board:   Seeed Studio XIAO ESP32-C6 (2.4GHz WiFi, onboard antenna)
// Radar:   Seeed MR60BHA2 (60GHz mmWave) -> UART0 default pins D6(TX)/D7(RX), VCC->5V, GND->GND
// Thermal: GY-MCU90640 (32x24 IR array, UART 115200) -> Cam TX->D10, Cam RX->D0, VCC->5V, GND->GND
// Buzzer:  Optional Active Buzzer -> (+) -> D1, (-) -> GND (driven by Cloud FSM state)
//
// Zero local thresholds, zero local offsets, zero duplicate LINE hooks:
// - Publishes raw vitals to MQTT (500ms, non-retained) for sub-second UI
// - Syncs raw vitals to Cloudflare /api/bed/live (3000ms, keep-alive, non-blocking)
//   for 24/7 D1 chart storage, threshold evaluation, and LINE alerts.
// =====================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include "Seeed_Arduino_mmWave.h"
#include "config.h"

#ifdef ESP32
#include <HardwareSerial.h>
HardwareSerial mmWaveSerial(0);
#else
#define mmWaveSerial Serial1
#endif

SEEED_MR60BHA2 mmWave;
HardwareSerial camSerial(1);
WiFiClientSecure mqttWifiClient;
PubSubClient mqtt(mqttWifiClient);
WiFiClientSecure cloudClient;

static const int CAM_RX_PIN = D10;  // Connect to GY-MCU90640 TX
static const int CAM_TX_PIN = D0;   // Connect to GY-MCU90640 RX
static const int BUZZER_PIN = D1;   // Optional Active Buzzer (+ to D1, - to GND)

static const uint32_t CAM_BAUD = 115200;
static const uint32_t MQTT_SEND_INTERVAL_MS = 500;
static const uint32_t CLOUD_SYNC_INTERVAL_MS = 3000;
static const uint32_t RADAR_TARGET_TIMEOUT_MS = 4000;
static const size_t CAM_FRAME_LEN = 1544;
static const float RAW_HOT_PIXEL_REF_C = 30.0f;  // Raw pixel count reference only

char topic_vitals[64];
char topic_status[64];
char topic_buzzer[64];

uint32_t last_mqtt_try_ms = 0;
uint32_t last_wifi_try_ms = 0;
uint32_t last_send_ms = 0;
uint32_t last_cloud_sync_ms = 0;
uint32_t last_cam_cmd_ms = 0;
uint32_t last_cam_ms = 0;
uint32_t last_radar_target_ms = 0;
uint32_t last_valid_vitals_ms = 0;

// Pure Raw Sensor State (never offset or cached past timeout)
float raw_heart_rate = 0;
float raw_breath_rate = 0;
float raw_distance_cm = 0;
float raw_motion_score = 0;  // 0-100 Sleep Motion Index (0-15 calm, 16-50 light move, >50 restless)
float raw_x_cm = 0;          // Target X position in cm (left/right from radar center)
float raw_y_cm = 0;          // Target Y position in cm (distance from radar)
float prev_x_cm = 0;
float prev_y_cm = 0;
bool has_prev_xy = false;
float prev_total_phase = 0;
bool has_prev_phase = false;
float raw_t_min = 0;
float raw_t_max = 0;
float raw_t_avg = 0;
float raw_t_roi = 0;
int raw_hot_n = 0;
float raw_heat_span = 0;
int mlx_ok = 0;

bool cloud_alert_active = false;
char cloud_rx_buf[512];
size_t cloud_rx_len = 0;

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

  float t_min = 1000.0f;
  float t_max = -1000.0f;
  double t_sum = 0.0;
  double roi_sum = 0.0;
  int roi_n = 0;
  int hot_n = 0;

  for (int i = 0; i < 768; i++) {
    const float t = le_i16(d + 4 + i * 2) / 100.0f;
    t_sum += t;
    if (t < t_min) t_min = t;
    if (t > t_max) t_max = t;
    if (t >= RAW_HOT_PIXEL_REF_C) hot_n++;

    const int x = i % 32;
    const int y = i / 32;
    if (x >= 12 && x < 20 && y >= 8 && y < 16) {
      roi_sum += t;
      roi_n++;
    }
  }

  const float avg = static_cast<float>(t_sum / 768.0);
  const float roi = roi_n > 0 ? static_cast<float>(roi_sum / roi_n) : avg;

  // Reject byte-shifted or corrupted frames (prevents negative glitch values)
  if (t_min < -15.0f || t_max > 120.0f || avg < 5.0f || avg > 70.0f) {
    return false;
  }

  raw_t_min = t_min;
  raw_t_max = t_max;
  raw_t_avg = avg;
  raw_t_roi = roi;
  raw_hot_n = hot_n;
  raw_heat_span = raw_t_max - raw_t_avg;
  mlx_ok = 1;
  last_cam_ms = millis();
  return true;
}

void pollCamera() {
  while (camSerial.available() > 0) {
    const uint8_t b = static_cast<uint8_t>(camSerial.read());

    // Strict 4-byte header sync (0x5A 0x5A 0x02 0x06)
    if (cam_len == 0) {
      if (b == 0x5A) cam_buf[cam_len++] = b;
      continue;
    }
    if (cam_len == 1) {
      if (b == 0x5A) {
        cam_buf[cam_len++] = b;
      } else {
        cam_len = 0;
      }
      continue;
    }
    if (cam_len == 2) {
      if (b == 0x02) {
        cam_buf[cam_len++] = b;
      } else {
        cam_len = (b == 0x5A) ? 1 : 0;
        if (cam_len == 1) cam_buf[0] = 0x5A;
      }
      continue;
    }
    if (cam_len == 3) {
      if (b == 0x06) {
        cam_buf[cam_len++] = b;
      } else {
        cam_len = (b == 0x5A) ? 1 : 0;
        if (cam_len == 1) cam_buf[0] = 0x5A;
      }
      continue;
    }

    if (cam_len < CAM_FRAME_LEN) {
      cam_buf[cam_len++] = b;
    }
    if (cam_len >= CAM_FRAME_LEN) {
      parseCamFrame(cam_buf);
      cam_len = 0;
    }
  }

  // Clear stale thermal readings if camera stops streaming > 3s
  if (mlx_ok && (millis() - last_cam_ms > 3000)) {
    mlx_ok = 0;
    raw_t_min = 0;
    raw_t_max = 0;
    raw_t_avg = 0;
    raw_t_roi = 0;
    raw_hot_n = 0;
    raw_heat_span = 0;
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

void connectWifi(bool wait) {
  if (WiFi.status() == WL_CONNECTED) return;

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
    Serial.printf("WiFi connecting to %s\n", WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }

  if (!wait) return;

  const uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 20000) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();
}

// Optional MQTT command callback strictly for local Buzzer control from Cloud/Admin
void mqttCallback(char *topic, byte *payload, unsigned int length) {
  if (strcmp(topic, topic_buzzer) != 0 || length == 0) return;
  const char c = static_cast<char>(payload[0]);
  cloud_alert_active = (c == '1' || c == 't' || c == 'T');
}

void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - last_mqtt_try_ms < 4000) return;
  last_mqtt_try_ms = millis();

  mqttWifiClient.setInsecure();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(20);
  mqtt.setSocketTimeout(10);
  mqtt.setCallback(mqttCallback);

  const bool ok = mqtt.connect(
      DEVICE_ID, MQTT_USER, MQTT_PASSWORD, topic_status, 1, true, "offline");
  if (ok) {
    mqtt.publish(topic_status, "online", true);
    mqtt.subscribe(topic_buzzer, 1);
    Serial.printf("MQTT connected %s:%d\n", MQTT_HOST, MQTT_PORT);
  }
}

// Non-blocking reader for Cloudflare HTTP keep-alive responses
// Checks if Cloud Brain returned {"fsm":{"state":"ALERTING"}} to drive D1 Buzzer
void pollCloudResponse() {
  while (cloudClient.available() > 0) {
    const char c = static_cast<char>(cloudClient.read());
    if (cloud_rx_len + 1 < sizeof(cloud_rx_buf)) {
      cloud_rx_buf[cloud_rx_len++] = c;
      cloud_rx_buf[cloud_rx_len] = '\0';
    }
    if (c == '}') {
      if (strstr(cloud_rx_buf, "\"state\":\"ALERTING\"")) {
        cloud_alert_active = true;
      } else if (strstr(cloud_rx_buf, "\"state\":\"NORMAL\"") ||
                 strstr(cloud_rx_buf, "\"state\":\"PENDING\"")) {
        cloud_alert_active = false;
      }
    }
  }
}

void postRawToCloud(const char *raw_vitals_array) {
  if (WiFi.status() != WL_CONNECTED || ALERT_HOOK_HOST[0] == '\0') return;

  if (!cloudClient.connected()) {
    cloudClient.stop();
    cloudClient.setInsecure();
    cloudClient.setTimeout(2);  // Short 2s connect cap so UART buffers never overflow
    if (!cloudClient.connect(ALERT_HOOK_HOST, 443)) {
      return;
    }
  }

  cloud_rx_len = 0;
  cloud_rx_buf[0] = '\0';

  char body[240];
  snprintf(body, sizeof(body),
           "{\"bed_id\":\"%s\",\"status\":\"online\",\"source\":\"device\","
           "\"sender_id\":\"hw-%s\",\"vitals\":%s}",
           DEVICE_ID, DEVICE_ID, raw_vitals_array);

  cloudClient.print("POST /api/bed/live HTTP/1.1\r\nHost: ");
  cloudClient.print(ALERT_HOOK_HOST);
  cloudClient.print("\r\nContent-Type: application/json\r\nConnection: keep-alive\r\nContent-Length: ");
  cloudClient.print(static_cast<int>(strlen(body)));
  cloudClient.print("\r\n\r\n");
  cloudClient.print(body);
}

// Pure Raw Vitals Array (15 elements):
// [presence, distance_cm, heart_rate, breath_rate, valid, mlx_ok,
//  t_min, t_max, t_avg, t_roi, hot_n, heat_span, motion_score, x_cm, y_cm]
void publishRawTelemetry(uint32_t now) {
  const int valid =
      (raw_distance_cm > 0.0f && (raw_heart_rate > 0.0f || raw_breath_rate > 0.0f)) ? 1 : 0;
  if (valid) {
    last_valid_vitals_ms = now;
  }
  const bool recently_valid =
      last_valid_vitals_ms > 0 && (now - last_valid_vitals_ms < 8000);
  const int presence =
      (raw_distance_cm > 0.0f && (valid || recently_valid)) ? 1 : 0;

  char line[184];
  snprintf(line, sizeof(line),
           "[%d,%.2f,%.2f,%.2f,%d,%d,%.2f,%.2f,%.2f,%.2f,%d,%.2f,%.1f,%.1f,%.1f]",
           presence, raw_distance_cm, raw_heart_rate, raw_breath_rate,
           valid, mlx_ok, raw_t_min, raw_t_max, raw_t_avg, raw_t_roi,
           raw_hot_n, raw_heat_span, raw_motion_score, raw_x_cm, raw_y_cm);

  Serial.println(line);

  // 1. Fast sub-second stream to MQTT (non-retained -> zero broker cache ghosting)
  if (mqtt.connected()) {
    mqtt.publish(topic_vitals, line, false);
  }

  // 2. Direct sync to Cloudflare Worker every 3s (24/7 D1 history + Central FSM + LINE)
  if (now - last_cloud_sync_ms >= CLOUD_SYNC_INTERVAL_MS) {
    last_cloud_sync_ms = now;
    postRawToCloud(line);
  }
}

void updateBuzzer(uint32_t now) {
  if (BUZZER_PIN < 0) return;
  if (cloud_alert_active) {
    digitalWrite(BUZZER_PIN, (now / 400) % 2 == 0 ? HIGH : LOW);
  } else {
    digitalWrite(BUZZER_PIN, LOW);
  }
}

void setup() {
  Serial.begin(115200);
#ifdef LED_BUILTIN
  pinMode(LED_BUILTIN, OUTPUT);
#endif
  if (BUZZER_PIN >= 0) {
    pinMode(BUZZER_PIN, OUTPUT);
    digitalWrite(BUZZER_PIN, LOW);
  }

  snprintf(topic_vitals, sizeof(topic_vitals), "health/%s/vitals", DEVICE_ID);
  snprintf(topic_status, sizeof(topic_status), "health/%s/status", DEVICE_ID);
  snprintf(topic_buzzer, sizeof(topic_buzzer), "health/%s/buzzer", DEVICE_ID);

  delay(400);  // Allow MR60BHA2 radar MCU to stabilize after power-up
  mmWave.begin(&mmWaveSerial);

  camSerial.setRxBufferSize(2048);
  camSerial.begin(CAM_BAUD, SERIAL_8N1, CAM_RX_PIN, CAM_TX_PIN);
  delay(200);
  camStartAuto();
  last_cam_cmd_ms = millis();

  connectWifi(true);
  connectMqtt();
  Serial.println("Passive Health v2.0 — Pure Raw Telemetry Reporter Ready");
}

void loop() {
  if (mmWave.update(20)) {
    float distance;
    if (mmWave.getDistance(distance)) {
      raw_distance_cm = distance;
      last_radar_target_ms = millis();
    }
    float heart_rate;
    if (mmWave.getHeartRate(heart_rate)) {
      raw_heart_rate = heart_rate;
    }
    float breath_rate;
    if (mmWave.getBreathRate(breath_rate)) {
      raw_breath_rate = breath_rate;
    }
    // Sleep Quality Motion Detection: combine chest phase delta + Doppler speed
    float total_phase, breath_phase, heart_phase;
    if (mmWave.getHeartBreathPhases(total_phase, breath_phase, heart_phase)) {
      if (has_prev_phase) {
        float delta = fabsf(total_phase - prev_total_phase);
        float phase_score = delta * 35.0f;
        if (phase_score > 100.0f) phase_score = 100.0f;
        raw_motion_score = raw_motion_score * 0.7f + phase_score * 0.3f;
      }
      prev_total_phase = total_phase;
      has_prev_phase = true;
    }
    PeopleCounting target_info;
    if (mmWave.getPeopleCountingTargetInfo(target_info) && !target_info.targets.empty()) {
      // Primary target XY position in cm (for AI sleep-quality & HR correlation)
      float x_cm = target_info.targets[0].x_point * 100.0f;
      float y_cm = target_info.targets[0].y_point * 100.0f;
      if (isfinite(x_cm) && isfinite(y_cm)) {
        raw_x_cm = x_cm;
        raw_y_cm = y_cm;
        if (has_prev_xy) {
          float xy_delta = hypotf(x_cm - prev_x_cm, y_cm - prev_y_cm);
          if (xy_delta > 3.0f && xy_delta < 150.0f) {
            float xy_score = xy_delta * 2.5f;
            if (xy_score > 100.0f) xy_score = 100.0f;
            if (xy_score > raw_motion_score) {
              raw_motion_score = raw_motion_score * 0.6f + xy_score * 0.4f;
            }
          }
        }
        prev_x_cm = x_cm;
        prev_y_cm = y_cm;
        has_prev_xy = true;
      }

      float max_speed = 0.0f;
      for (size_t i = 0; i < target_info.targets.size(); i++) {
        float sp = fabsf(static_cast<float>(target_info.targets[i].dop_index)) * RANGE_STEP;
        if (sp > max_speed) max_speed = sp;
      }
      float dop_score = max_speed * 2.0f;
      if (dop_score > 100.0f) dop_score = 100.0f;
      if (dop_score > raw_motion_score) {
        raw_motion_score = raw_motion_score * 0.5f + dop_score * 0.5f;
      }
    }
  }

  // Anti-Ghost Reset: Seeed getDistance() stops returning true when _rangeFlag == 0.
  // Clear latched distance, HR, and BR after 4s of no radar target.
  const uint32_t now = millis();
  if (last_radar_target_ms > 0 && (now - last_radar_target_ms > RADAR_TARGET_TIMEOUT_MS)) {
    raw_distance_cm = 0;
    raw_heart_rate = 0;
    raw_breath_rate = 0;
    raw_motion_score = 0;
    raw_x_cm = 0;
    raw_y_cm = 0;
    has_prev_xy = false;
    has_prev_phase = false;
    last_radar_target_ms = 0;
    last_valid_vitals_ms = 0;
  }

  pollCamera();
  pollCloudResponse();
  mqtt.loop();
  connectWifi(false);
  connectMqtt();
  updateBuzzer(now);

  if (now - last_cam_cmd_ms > 5000 && !mlx_ok) {
    last_cam_cmd_ms = now;
    camStartAuto();
  }

  if (now - last_send_ms >= MQTT_SEND_INTERVAL_MS) {
    last_send_ms = now;
#ifdef LED_BUILTIN
    digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
#endif
    publishRawTelemetry(now);
  }
}
