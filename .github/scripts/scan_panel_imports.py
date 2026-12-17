"""Fail closed on suspected secrets or incomplete scans before publishing imported files."""

import argparse
from pathlib import Path
import subprocess
import tempfile


def scan_imports(website, contrib, scanner='gitleaks'):
    targets = [
        Path(website) / 'docs/gallery.json',
        Path(website) / 'docs/panels',
        Path(contrib) / 'panels',
    ]
    with tempfile.TemporaryDirectory(prefix='panel-secret-scan-') as temporary:
        config = Path(temporary) / 'gitleaks.toml'
        config.write_text('[extend]\nuseDefault = true\n', encoding='utf-8')
        for target in targets:
            if not target.exists():
                raise FileNotFoundError(f'Missing required secret-scan target: {target}')
            result = subprocess.run([
                scanner, 'dir', str(target.resolve()), '--config', str(config),
                '--gitleaks-ignore-path', temporary, '--ignore-gitleaks-allow',
                '--redact=100', '--no-banner', '--no-color', '--log-level', 'error',
                '--max-archive-depth', '3', '--max-decode-depth', '5', '--timeout', '300',
            ], capture_output=True, timeout=330)
            # Some scanner read/archive errors are logged without a nonzero exit.
            if result.returncode or result.stderr.strip() or result.stdout.strip():
                raise RuntimeError(
                    f'Secret scan blocked publication of {target}: suspected secrets or an incomplete scan. '
                    'Inspect the files locally with Gitleaks and full redaction; scanner output is withheld '
                    'from CI logs to avoid exposing submitted credentials.'
                )
            print(f'Secret scan passed: {target}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--website', type=Path, default=Path('.'))
    parser.add_argument('--contrib', type=Path, required=True)
    args = parser.parse_args()
    scan_imports(args.website, args.contrib)


if __name__ == '__main__':
    main()
