// Standalone host test; compile with a C++11 (or newer) compiler and -Iinclude.
#include "frame_receiver.h"

#include <assert.h>
#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

using hermes47::FrameReceiver;
using hermes47::kFrameBytes;

struct FakeOutput : hermes47::Output {
    std::string replies;
    std::vector<uint8_t> displayed;
    uint64_t now = 0;
    uint64_t drawDuration = 0;
    size_t refreshes = 0;
    bool succeed = true;

    void reply(const char *text) override { replies += text; }
    uint64_t clockMs() const override { return now; }
    bool refresh(uint8_t *frame, uint32_t) override {
        ++refreshes;
        displayed.assign(frame, frame + kFrameBytes);
        now += drawDuration;
        return succeed;
    }
};

struct Fixture {
    // Guard bytes also catch payload-buffer overruns.
    std::vector<uint8_t> buffer = std::vector<uint8_t>(kFrameBytes + 2, 0xa5);
    FakeOutput output;
    FrameReceiver receiver;

    explicit Fixture(bool memory = true)
        : receiver(memory ? buffer.data() + 1 : nullptr, output) {
        receiver.begin(0, false, 0);
    }
    void at(uint64_t time) { output.now = time; }
    void send(const std::string &text) {
        for (unsigned char byte : text) {
            receiver.feed(byte, output.now);
        }
    }
    void send(const std::vector<uint8_t> &data, size_t count = SIZE_MAX) {
        for (size_t i = 0; i < std::min(count, data.size()); ++i) {
            receiver.feed(data[i], output.now);
        }
    }
    void expect(const char *text) {
        if (output.replies != text) {
            std::cerr << "Expected: " << text << "Actual: " << output.replies;
        }
        assert(output.replies == text);
        output.replies.clear();
        assert(buffer.front() == 0xa5 && buffer.back() == 0xa5);
    }
    void hello() {
        send("HELLO\n");
        expect("READY HERMES47 2\n");
    }
};

void put32(std::vector<uint8_t> &bytes, size_t offset, uint32_t value) {
    for (unsigned i = 0; i < 4; ++i) {
        bytes[offset + i] = static_cast<uint8_t>(value >> (8 * i));
    }
}

std::vector<uint8_t> frame() {
    std::vector<uint8_t> result(20 + kFrameBytes);
    memcpy(result.data(), "HERMES47", 8);
    put32(result, 8, 1);
    put32(result, 12, kFrameBytes);
    // zlib.crc32(bytes(i & 255 for i in range(259200))) == 1213646758.
    put32(result, 16, 1213646758u);
    for (size_t i = 0; i < kFrameBytes; ++i) {
        result[20 + i] = static_cast<uint8_t>(i);
    }
    return result;
}

void handshakeAndRefresh(const std::vector<uint8_t> &data) {
    Fixture f;
    f.send(data);
    f.expect("");
    assert(f.output.refreshes == 0);
    f.send("STATUS\n");
    f.expect("STATUS 0 0\n");
    f.hello();
    f.output.drawDuration = 4000;
    f.send(data, 20 + kFrameBytes - 1);
    assert(f.output.refreshes == 0);
    f.expect("");
    f.receiver.feed(data.back(), f.output.now);
    f.expect("ACK 1213646758\n");
    assert(f.output.refreshes == 1);
    assert(std::equal(f.output.displayed.begin(), f.output.displayed.end(),
                      data.begin() + 20));
    f.send("STATUS\n");
    f.expect("STATUS 1213646758 300000\n");

    auto corrupt = data;
    corrupt.back() ^= 1;
    f.send(corrupt);
    f.expect("ERR crc\n");
    f.hello();
    f.send("STATUS\n");
    f.expect("STATUS 1213646758 300000\n");

    // A rate-limited packet is consumed even if it contains command-like bytes.
    auto embedded = data;
    memcpy(embedded.data() + 32, "HELLO\nSTATUS\n", 13);
    uint32_t crc = 0xffffffffu;
    for (size_t i = 20; i < embedded.size(); ++i) {
        crc = hermes47::updateCrc(crc, embedded[i]);
    }
    put32(embedded, 16, crc ^ 0xffffffffu);
    f.send(embedded, embedded.size() - 1);
    f.expect("");
    f.receiver.feed(embedded.back(), f.output.now);
    f.expect("ERR rate-limit\n");
    assert(f.output.refreshes == 1);

    // Reconnect and HELLO do not reset the refresh deadline or CRC.
    f.receiver.resetSession();
    f.at(303999);
    f.hello();
    f.send("STATUS\n");
    f.expect("STATUS 1213646758 1\n");
    f.send(data, 20);
    f.at(304000);
    for (size_t i = 20; i < data.size(); ++i) {
        f.receiver.feed(data[i], f.output.now);
    }
    f.expect("ERR rate-limit\n");
    assert(f.output.refreshes == 1);
    f.send(data);
    f.expect("ACK 1213646758\n");
    assert(f.output.refreshes == 2);
}

void errorsAndRecovery(const std::vector<uint8_t> &data) {
    Fixture f;
    auto bad = data;
    const size_t offsets[] = {0, 8, 12};
    const char *reasons[] = {"ERR magic\n", "ERR version\n", "ERR length\n"};
    for (size_t i = 0; i < 3; ++i) {
        f.hello();
        bad = data;
        bad[offsets[i]] ^= 0x80;
        f.send(bad);
        f.expect(reasons[i]);
        assert(f.output.refreshes == 0);
    }
    f.hello();
    bad = data;
    bad.back() ^= 1;
    f.send(bad);
    f.expect("ERR crc\n");
    f.hello();

    // Partial header and payload both have a strict total 15-second deadline.
    for (size_t count : {size_t(1), size_t(19), size_t(2000)}) {
        f.send(data, count);
        f.at(f.output.now + 14999);
        f.receiver.tick(f.output.now);
        f.expect("");
        f.at(f.output.now + 1);
        f.receiver.tick(f.output.now);
        f.expect("ERR timeout\n");
        f.send("garbageHHELLO\n");
        f.expect("READY HERMES47 2\n");
        assert(f.output.refreshes == 0);
    }
    // feed itself expires a stalled transfer before consuming the new HELLO.
    f.send(data, 100);
    f.at(f.output.now + 15001);
    f.send("HELLO\n");
    f.expect("ERR timeout\nREADY HERMES47 2\n");
    f.send(data);
    f.expect("ACK 1213646758\n");
    f.hello();
    f.send("STATUS\n");
    f.expect("STATUS 1213646758 300000\n");
}

void resourceAndClockSafety(const std::vector<uint8_t> &data) {
    Fixture missing(false);
    missing.hello();
    missing.send(data);
    missing.expect("ERR memory\n");
    assert(missing.output.refreshes == 0);

    Fixture failed;
    failed.output.succeed = false;
    failed.hello();
    failed.send(data);
    failed.expect("ERR display\n");
    failed.hello();
    failed.send("STATUS\n");
    failed.expect("STATUS 0 300000\n");
    failed.send(data);
    failed.expect("ERR rate-limit\n");
    assert(failed.output.refreshes == 1);

    Fixture reboot;
    const uint64_t boot = (uint64_t(1) << 32) - 100;
    reboot.at(boot);
    reboot.receiver.begin(boot, true, 1213646758u);
    reboot.send("STATUS\n");
    reboot.expect("STATUS 1213646758 300000\n");
    reboot.hello();
    reboot.at(boot + 300000);
    reboot.send(data);
    reboot.expect("ACK 1213646758\n");
}

void chunkedTransfer(const std::vector<uint8_t> &data) {
    Fixture f;
    f.hello();
    for (size_t offset = 0; offset < data.size(); offset += 1024) {
        f.at(f.output.now + 2);
        for (size_t i = offset; i < std::min(offset + 1024, data.size()); ++i) {
            f.receiver.feed(data[i], f.output.now);
        }
    }
    f.expect("ACK 1213646758\n");
    assert(f.output.refreshes == 1);

    Fixture drip;
    drip.hello();
    drip.send(data, 20);
    drip.at(14000);
    drip.receiver.feed(data[20], drip.output.now);
    drip.at(15000);
    drip.receiver.tick(drip.output.now);
    drip.expect("ERR timeout\n");
    assert(drip.output.refreshes == 0);
}

void physicalNavigation(const std::vector<uint8_t> &data) {
    Fixture f;
    auto navigation = data;
    put32(navigation, 8, 2);
    f.hello();
    f.send("CAPS\n");
    f.expect("CAPS TOUCH 0 BUTTON 0\n");
    f.send(navigation);
    f.expect("ERR navigation\n");
    assert(f.output.refreshes == 0);
    f.hello();
    assert(f.receiver.requestNavigation(0));
    f.hello();
    assert(!f.receiver.requestNavigation(0));
    f.send("NAVSTATUS\n");
    f.expect("NAVSTATUS 1 0\n");
    f.send(navigation);
    f.expect("ACK 1213646758\n");
    assert(f.output.refreshes == 1);
    assert(!f.receiver.requestNavigation(2999));
    f.send(data);
    f.expect("ERR rate-limit\n");
    f.at(3000);
    assert(f.receiver.requestNavigation(f.output.now));
    f.send(navigation);
    f.expect("ACK 1213646758\n");
    assert(f.output.refreshes == 2);
    f.send(navigation);
    f.expect("ERR navigation\n");
    f.hello();
    f.at(6000);
    assert(f.receiver.requestNavigation(f.output.now));
    f.send("CANCEL\n");
    f.expect("CANCELLED\n");
    assert(f.receiver.requestNavigation(f.output.now));
    f.send(navigation, 20);
    assert(!f.receiver.requestNavigation(f.output.now));
    for (size_t i = 20; i < navigation.size(); ++i) {
        f.receiver.feed(navigation[i], f.output.now);
    }
    f.expect("ACK 1213646758\n");
    f.at(9000);
    assert(f.receiver.requestNavigation(f.output.now));
    f.at(39000);
    f.receiver.tick(f.output.now);
    f.send("NAVSTATUS\n");
    f.expect("NAVSTATUS 0 0\n");
    f.send(navigation);
    f.expect("ERR navigation\n");
    assert(f.output.refreshes == 3);
}

int main() {
    uint32_t crc = 0xffffffffu;
    for (const char *s = "123456789"; *s; ++s) {
        crc = hermes47::updateCrc(crc, static_cast<uint8_t>(*s));
    }
    assert((crc ^ 0xffffffffu) == 0xcbf43926u);
    const auto data = frame();
    handshakeAndRefresh(data);
    errorsAndRecovery(data);
    resourceAndClockSafety(data);
    chunkedTransfer(data);
    physicalNavigation(data);
    std::cout << "Protocol tests passed\n";
}
