"""Private renderer process whose lifetime belongs to the gateway's stdin pipe."""

import logging
import os
from pathlib import Path
import sys
import threading

LOG = logging.getLogger("hermes-paper.worker")


def watch_parent(descriptor):
    data = os.read(descriptor, 1)
    if data:
        LOG.error("Unexpected gateway control-pipe data; stopping USB dashboard")
        os._exit(1)
    LOG.info("Gateway control pipe closed; stopping USB dashboard")
    os._exit(0)


def main():
    threading.Thread(target=watch_parent, args=(sys.stdin.fileno(),),
                     name="hermes-paper:parent", daemon=True).start()
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import bridge

    return bridge.main()


if __name__ == "__main__":
    raise SystemExit(main())
