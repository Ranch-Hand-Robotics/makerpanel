#pragma once

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

namespace hermes47 {

constexpr size_t kFrameBytes = 960 * 540 / 2;
constexpr uint64_t kRefreshIntervalMs = 300000;
constexpr uint64_t kFrameTimeoutMs = 15000;
constexpr uint64_t kNavigationIntervalMs = 3000;
constexpr uint64_t kNavigationGrantMs = 30000;

inline uint32_t updateCrc(uint32_t crc, uint8_t byte) {
    static const uint32_t table[16] = {
        0x00000000u, 0x1db71064u, 0x3b6e20c8u, 0x26d930acu,
        0x76dc4190u, 0x6b6b51f4u, 0x4db26158u, 0x5005713cu,
        0xedb88320u, 0xf00f9344u, 0xd6d6a3e8u, 0xcb61b38cu,
        0x9b64c2b0u, 0x86d3d2d4u, 0xa00ae278u, 0xbdbdf21cu
    };
    crc ^= byte;
    crc = (crc >> 4) ^ table[crc & 0x0fu];
    return (crc >> 4) ^ table[crc & 0x0fu];
}

class Output {
public:
    virtual void reply(const char *line) = 0;
    virtual bool refresh(uint8_t *frame, uint32_t crc) = 0;
    virtual uint64_t clockMs() const = 0;
    virtual void capabilities() { reply("CAPS TOUCH 0 BUTTON 0\n"); }
    virtual ~Output() = default;
};

// No allocation, unaligned reads, or dependence on Arduino/USB in the parser.
class FrameReceiver {
public:
    FrameReceiver(uint8_t *frame, Output &output)
        : frame_(frame), output_(output) {}

    void begin(uint64_t now, bool previouslyRefreshed, uint32_t lastCrc) {
        lastCrc_ = lastCrc;
        hasRefreshed_ = previouslyRefreshed;
        lastRefreshMs_ = now;
        navigationGranted_ = false;
        resetSession();
    }

    void resetSession() {
        state_ = State::SeekingHello;
        used_ = 0;
        helloMatch_ = 0;
        statusMatch_ = 0;
    }

    uint64_t remaining(uint64_t now) const {
        if (!hasRefreshed_) {
            return 0;
        }
        const uint64_t elapsed = now - lastRefreshMs_;
        return elapsed >= kRefreshIntervalMs ? 0 : kRefreshIntervalMs - elapsed;
    }

    uint64_t navigationRemaining(uint64_t now) const {
        if (!hasRefreshed_) {
            return 0;
        }
        const uint64_t elapsed = now - lastRefreshMs_;
        return elapsed >= kNavigationIntervalMs ? 0 : kNavigationIntervalMs - elapsed;
    }

    bool busy() const {
        return state_ != State::SeekingHello && state_ != State::Ready;
    }

    bool requestNavigation(uint64_t now) {
        tick(now);
        if (busy() || navigationRemaining(now) || navigationGranted_) {
            return false;
        }
        navigationGranted_ = true;
        navigationGrantedMs_ = now;
        return true;
    }

    void tick(uint64_t now) {
        if (navigationGranted_ && now - navigationGrantedMs_ >= kNavigationGrantMs) {
            navigationGranted_ = false;
        }
        if (state_ != State::SeekingHello && state_ != State::Ready &&
            now - startedMs_ >= kFrameTimeoutMs) {
            fail("timeout");
        }
    }

    void feed(uint8_t byte, uint64_t now) {
        tick(now);
        if (state_ == State::SeekingHello) {
            seek(byte, now);
            return;
        }
        if (state_ == State::Ready) {
            state_ = State::Prefix;
            used_ = 0;
            startedMs_ = now;
        }
        if (state_ == State::Prefix) {
            header_[used_++] = byte;
            if (matches("HELLO\n", 6)) {
                if (used_ == 6) {
                    ready();
                }
            } else if (matches("STATUS\n", 7)) {
                if (used_ == 7) {
                    status(now);
                    state_ = State::Ready;
                    used_ = 0;
                }
            } else if (matches("NAVSTATUS\n", 10)) {
                if (used_ == 10) {
                    char line[64];
                    snprintf(line, sizeof(line), "NAVSTATUS %u %lu\n",
                             navigationGranted_ ? 1u : 0u,
                             static_cast<unsigned long>(navigationRemaining(now)));
                    output_.reply(line);
                    state_ = State::Ready;
                    used_ = 0;
                }
            } else if (matches("CAPS\n", 5)) {
                if (used_ == 5) {
                    output_.capabilities();
                    state_ = State::Ready;
                    used_ = 0;
                }
            } else if (matches("CANCEL\n", 7)) {
                if (used_ == 7) {
                    navigationGranted_ = false;
                    output_.reply("CANCELLED\n");
                    state_ = State::Ready;
                    used_ = 0;
                }
            } else if (matches("HERMES47", 8)) {
                if (used_ == 8) {
                    state_ = State::Header;
                }
            } else {
                fail("magic");
                seek(byte, now);
            }
            return;
        }
        if (state_ == State::Header) {
            header_[used_++] = byte;
            if (used_ != sizeof(header_)) {
                return;
            }
            const uint32_t version = read32(header_ + 8);
            navigationFrame_ = version == 2;
            if (version != 1 && version != 2) {
                fail("version");
            } else if (read32(header_ + 12) != kFrameBytes) {
                fail("length");
            } else {
                navigationAuthorized_ = navigationGranted_;
                limited_ = navigationFrame_ ? navigationRemaining(now) != 0 : remaining(now) != 0;
                expectedCrc_ = read32(header_ + 16);
                crc_ = 0xffffffffu;
                used_ = 0;
                state_ = State::Payload;
            }
            return;
        }
        // Even a rate-limited payload is fully consumed, never parsed as commands.
        if (frame_ != nullptr) {
            frame_[used_] = byte;
        }
        ++used_;
        crc_ = updateCrc(crc_, byte);
        if (used_ != kFrameBytes) {
            return;
        }
        if ((crc_ ^ 0xffffffffu) != expectedCrc_) {
            fail("crc");
        } else if (navigationFrame_ && !navigationAuthorized_) {
            fail("navigation");
        } else if (limited_) {
            output_.reply("ERR rate-limit\n");
            state_ = State::Ready;
        } else if (frame_ == nullptr) {
            fail("memory");
        } else {
            navigationGranted_ = false;
            // Reserve the interval before any panel activity; errors cannot undo it.
            hasRefreshed_ = true;
            lastRefreshMs_ = now;
            const bool refreshed = output_.refresh(frame_, expectedCrc_);
            // Count from power-off, not from before a blocking clear/draw.
            lastRefreshMs_ = output_.clockMs();
            if (!refreshed) {
                fail("display");
                return;
            }
            lastCrc_ = expectedCrc_;
            char line[48];
            snprintf(line, sizeof(line), "ACK %lu\n",
                     static_cast<unsigned long>(lastCrc_));
            output_.reply(line);
            state_ = State::Ready;
        }
        used_ = 0;
    }

private:
    enum class State { SeekingHello, Ready, Prefix, Header, Payload };

    static uint32_t read32(const uint8_t *bytes) {
        return static_cast<uint32_t>(bytes[0]) |
               (static_cast<uint32_t>(bytes[1]) << 8) |
               (static_cast<uint32_t>(bytes[2]) << 16) |
               (static_cast<uint32_t>(bytes[3]) << 24);
    }

    bool matches(const char *text, size_t length) const {
        return used_ <= length && memcmp(header_, text, used_) == 0;
    }

    void ready() {
        state_ = State::Ready;
        used_ = 0;
        helloMatch_ = statusMatch_ = 0;
        output_.reply("READY HERMES47 2\n");
    }

    void status(uint64_t now) {
        char line[64];
        snprintf(line, sizeof(line), "STATUS %lu %lu\n",
                 static_cast<unsigned long>(lastCrc_),
                 static_cast<unsigned long>(remaining(now)));
        output_.reply(line);
    }

    void seek(uint8_t byte, uint64_t now) {
        static const char hello[] = "HELLO\n";
        static const char query[] = "STATUS\n";
        helloMatch_ = byte == hello[helloMatch_] ? helloMatch_ + 1
                                                : (byte == 'H' ? 1 : 0);
        statusMatch_ = byte == query[statusMatch_] ? statusMatch_ + 1
                                                  : (byte == 'S' ? 1 : 0);
        if (helloMatch_ == sizeof(hello) - 1) {
            ready();
        } else if (statusMatch_ == sizeof(query) - 1) {
            status(now);
            statusMatch_ = 0;
        }
    }

    void fail(const char *reason) {
        char line[40];
        snprintf(line, sizeof(line), "ERR %s\n", reason);
        output_.reply(line);
        resetSession();
    }

    uint8_t *frame_;
    Output &output_;
    State state_ = State::SeekingHello;
    uint8_t header_[20] = {};
    size_t used_ = 0;
    size_t helloMatch_ = 0;
    size_t statusMatch_ = 0;
    uint64_t startedMs_ = 0;
    uint64_t lastRefreshMs_ = 0;
    uint32_t lastCrc_ = 0;
    uint32_t expectedCrc_ = 0;
    uint32_t crc_ = 0;
    bool hasRefreshed_ = false;
    bool limited_ = false;
    bool navigationFrame_ = false;
    bool navigationAuthorized_ = false;
    bool navigationGranted_ = false;
    uint64_t navigationGrantedMs_ = 0;
};

}  // namespace hermes47
