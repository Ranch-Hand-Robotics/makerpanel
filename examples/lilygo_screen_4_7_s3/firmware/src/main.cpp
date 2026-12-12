#include <Arduino.h>
#include <Preferences.h>
#include <esp_heap_caps.h>
#include <esp_timer.h>
#include <epd_driver.h>
#include <Wire.h>
#include <TouchDrvGT911.hpp>
#include <utilities.h>

#include "frame_receiver.h"

namespace {

Preferences settings;
bool storageReady = false;
bool panelReady = false;
uint32_t persistedCrc = 0;
TouchDrvGT911 touch;
bool touchReady = false;

uint64_t nowMs() {
    return static_cast<uint64_t>(esp_timer_get_time()) / 1000;
}

class PanelOutput : public hermes47::Output {
public:
    void reply(const char *line) override {
        Serial.print(line);
    }

    void capabilities() override {
        Serial.printf("CAPS TOUCH %u BUTTON 1\n", touchReady ? 1u : 0u);
    }

    uint64_t clockMs() const override {
        return nowMs();
    }

    bool refresh(uint8_t *frame, uint32_t crc) override {
        // A persistent intent makes resets/re-enumeration conservative: after any
        // attempted refresh, reboot starts a full five-minute quiet period.
        if (!storageReady || settings.putBool("refreshed", true) != 1) {
            return false;
        }
        if (!panelReady) {
            epd_init();
            panelReady = true;
        }
        epd_poweron();
        epd_clear();
        epd_draw_grayscale_image(epd_full_screen(), frame);
        epd_poweroff();
        if (settings.putUInt("last_crc", crc) != sizeof(uint32_t)) {
            return false;
        }
        persistedCrc = crc;
        return true;
    }
};

PanelOutput output;
hermes47::FrameReceiver *receiver = nullptr;

void setupInput() {
    pinMode(BUTTON_1, INPUT_PULLUP);
    Wire.begin(BOARD_SDA, BOARD_SCL);
    Wire.setTimeOut(20);
    pinMode(TOUCH_INT, OUTPUT);
    digitalWrite(TOUCH_INT, HIGH);
    for (uint8_t address : {uint8_t(0x14), uint8_t(0x5d)}) {
        Wire.beginTransmission(address);
        if (Wire.endTransmission() == 0) {
            touch.setPins(-1, TOUCH_INT);
            touchReady = touch.begin(Wire, address, BOARD_SDA, BOARD_SCL);
            if (touchReady) {
                touch.setMaxCoordinates(EPD_WIDTH, EPD_HEIGHT);
                touch.setSwapXY(true);
                touch.setMirrorXY(false, true);
                break;
            }
        }
    }
}

void pollInput(uint64_t now) {
    static uint64_t nextTouch = 0;
    static bool touchHeld = false;
    static bool buttonHeld = false;
    static uint64_t buttonStarted = 0;
    if (touchReady && now >= nextTouch && !receiver->busy()) {
        nextTouch = now + 300;
        int16_t x = 0, y = 0;
        const bool pressed = touch.getPoint(&x, &y, 1) != 0;
        if (pressed && !touchHeld && x >= 0 && x < EPD_WIDTH &&
            y >= 0 && y < EPD_HEIGHT && receiver->requestNavigation(now)) {
            Serial.printf("EVENT TAP %d %d\n", x, y);
        }
        touchHeld = pressed;
    }
    const bool pressed = digitalRead(BUTTON_1) == LOW;
    if (pressed && !buttonHeld) {
        buttonStarted = now;
    } else if (!pressed && buttonHeld && now - buttonStarted >= 40 &&
               receiver->requestNavigation(now)) {
        Serial.println(now - buttonStarted >= 900 ? "EVENT BUTTON LONG" : "EVENT BUTTON SHORT");
    }
    buttonHeld = pressed;
}

}  // namespace

void setup() {
    // HWCDC's default 256-byte queue drops bursts from 1024-byte host writes.
    Serial.setRxBufferSize(16384);
    Serial.begin(115200);
    storageReady = settings.begin("hermes47", false);
    // Unknown/corrupt storage must not allow a reset to bypass the rate limit.
    const bool previous = !storageReady || settings.getBool("refreshed", false);
    persistedCrc = storageReady ? settings.getUInt("last_crc", 0) : 0;
    auto *frame = static_cast<uint8_t *>(
        heap_caps_malloc(hermes47::kFrameBytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    static hermes47::FrameReceiver instance(frame, output);
    receiver = &instance;
    receiver->begin(nowMs(), previous, persistedCrc);
    setupInput();
    // Deliberately do not initialize, clear, or power on the paper at startup.
}

void loop() {
    // Native CDC's bool can briefly drop during USB idle/resume without a
    // disconnect. Only the protocol timeout may discard an incomplete frame.
    receiver->tick(nowMs());
    pollInput(nowMs());
    uint8_t bytes[512];
    const size_t count = Serial.read(bytes, sizeof(bytes));
    if (count > sizeof(bytes)) {
        delay(1);
        return;
    }
    for (size_t i = 0; i < count; ++i) {
        receiver->feed(bytes[i], nowMs());
    }
    if (count == 0) {
        delay(1);
    } else {
        yield();
    }
}
