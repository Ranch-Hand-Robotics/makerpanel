"""Back up imported submissions and close unchanged issues after successful deployment."""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
import zipfile

from import_approved_panels import (
    APPROVAL_LABEL, BLOCKING_LABELS, SOURCE_REPOSITORY, api_json, api_list,
    SubmissionError, json_text, submission_feedback, verify_archive,
)


MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_EXPANDED_BYTES = 250 * 1024 * 1024
MAX_MEMBERS = 2000


def explode_zip(source, destination):
    """Extract regular files only into a new, isolated directory."""
    try:
        _explode_zip(source, destination)
    except (zipfile.BadZipFile, NotImplementedError) as error:
        raise SubmissionError(
            'The attached ZIP is corrupt or uses unsupported compression. Re-upload it as a standard ZIP.'
        ) from error


def _explode_zip(source, destination):
    seen = set()
    total = 0
    with zipfile.ZipFile(source) as archive:
        members = archive.infolist()
        if len(members) > MAX_MEMBERS:
            raise SubmissionError(
                f'Too many ZIP members: {source}',
                public_reason=f'The ZIP contains too many entries; use at most {MAX_MEMBERS} files and directories.')
        for member in members:
            name = member.orig_filename
            path = PurePosixPath(name)
            mode = member.external_attr >> 16
            if (not name or '\\' in name or path.is_absolute()
                    or any(part in ('..', '.', '') or part.lower() == '.git'
                           or re.search(r'[<>:"|?*\x00-\x1f]', part) or part.endswith((' ', '.'))
                           or re.fullmatch(r'(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?', part, re.I)
                           for part in name.rstrip('/').split('/'))
                    or (stat.S_IFMT(mode) not in (0, stat.S_IFREG, stat.S_IFDIR))):
                raise SubmissionError(
                    f'Unsafe ZIP member: {name!r}',
                    public_reason='The ZIP contains unsafe paths, symlinks or special files. '
                                  'Repackage it using ordinary files and safe relative paths.')
            normalized = str(path).casefold()
            if normalized in seen:
                raise SubmissionError(
                    f'Duplicate ZIP member: {name!r}',
                    public_reason='The ZIP has duplicate paths, including names differing only in letter case. '
                                  'Give each file a unique path and re-upload the ZIP.')
            seen.add(normalized)
            total += member.file_size
            if member.file_size > MAX_FILE_BYTES or total > MAX_EXPANDED_BYTES or member.flag_bits & 1:
                raise SubmissionError(
                    f'Encrypted or oversized ZIP: {source}',
                    public_reason='The ZIP is encrypted or too large. Remove encryption and keep each file '
                                  'at most 50 MiB and the expanded ZIP at most 250 MiB.')
            target = destination.joinpath(*path.parts)
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(member) as content, target.open('xb') as output:
                shutil.copyfileobj(content, output)


def backup_imports(entries, website, contrib, *, feedback_token=None):
    website, contrib = Path(website).resolve(), Path(contrib).resolve()
    with tempfile.TemporaryDirectory(prefix='panel-backup-') as temporary:
        staging = Path(temporary)
        for entry in entries:
            slug, revision = entry['slug'], entry['source_revision']
            panel = website / 'docs/panels' / slug
            verify_archive(panel, revision)
            relative = Path('panels') / slug / 'submissions' / revision
            target = contrib / relative
            archive = panel / 'submissions' / revision
            if target.exists():
                # Original archives are immutable; PR edits belong in editable/.
                for source in archive.rglob('*'):
                    if source.is_file() and (not (target / source.relative_to(archive)).is_file()
                            or (target / source.relative_to(archive)).read_bytes() != source.read_bytes()):
                        raise ValueError(f'Backup differs from original archive: {target}')
                if not (target / 'backup.json').is_file():
                    raise ValueError(f'Incomplete backup: {target}')
                continue
            staged = staging / relative
            shutil.copytree(archive, staged)
            manifest = json.loads((archive / 'attachments.json').read_text(encoding='utf-8'))
            issue = json.loads((archive / 'submission.json').read_text(encoding='utf-8'))['issue']
            with submission_feedback(issue, feedback_token):
                for item in manifest:
                    source = archive / item['file']
                    if source.stat().st_size > MAX_FILE_BYTES:
                        raise SubmissionError(
                            f'Attachment exceeds repository file limit: {source}',
                            public_reason='An attachment exceeds the 50 MiB repository file limit. '
                                          'Reduce its size and re-upload it.')
                    editable = staged / 'editable' / source.stem
                    if source.suffix == '.zip':
                        explode_zip(source, editable)
                    else:
                        editable.mkdir(parents=True)
                        original = item['original_name']
                        safe_name = (
                            re.fullmatch(r'[\w .-]+', original) and not original.endswith((' ', '.'))
                            and original.lower() != '.git'
                            and not re.fullmatch(r'(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?', original, re.I)
                        )
                        name = original if safe_name else source.name
                        shutil.copyfile(source, editable / name)
            files = {
                path.relative_to(staged).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
                for path in staged.rglob('*') if path.is_file()
            }
            (staged / 'backup.json').write_text(json_text({
                'source_url': entry['source_url'], 'source_revision': revision, 'files': files,
            }), encoding='utf-8')
            readme = staging / 'panels' / slug / 'README.md'
            if not (contrib / 'panels' / slug / 'README.md').exists():
                readme.write_text(
                    f'# Contribution {entry["issue_number"]}\n\n'
                    f'[Original submission]({entry["source_url"]})\n\n'
                    f'[Gallery page](https://makerpanel.tech/panels/{slug}/index.html)\n\n'
                    'Original issue data, attachment manifests and uploads are preserved under '
                    '`submissions/<revision>/`. Edit files in each revision\'s `editable/` '
                    'directory with a pull request; ZIPs are expanded into separate attachment '
                    'directories. Keep original archives, checksums, attribution and licenses intact.\n\n'
                    'Merged PRs do not automatically update the website. Request maintainer '
                    'review and publication of the updated design.\n', encoding='utf-8')
        for source in staging.rglob('*'):
            if source.is_file():
                destination = contrib / source.relative_to(staging)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)


def close_imports(entries, website, contrib, token):
    # Validate the entire batch before performing the first irreversible API update.
    pending = []
    for entry in entries:
        panel = Path(website) / 'docs/panels' / entry['slug']
        verify_archive(panel, entry['source_revision'])
        archive = panel / 'submissions' / entry['source_revision']
        marker = Path(contrib) / 'panels' / entry['slug'] / 'submissions' / entry['source_revision'] / 'backup.json'
        backup = json.loads(marker.read_text(encoding='utf-8'))
        if backup['source_revision'] != entry['source_revision']:
            raise ValueError(f'Backup revision mismatch: {entry["slug"]}')
        for relative, digest in backup['files'].items():
            path = marker.parent / relative
            # Editable files may have subsequent PR improvements; original uploads may not.
            if relative.startswith('editable/'):
                continue
            if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError(f'Backup checksum mismatch: {path}')
        snapshot = json.loads((archive / 'submission.json').read_text(encoding='utf-8'))
        number = entry['issue_number']
        current = api_json(f'issues/{number}', token)
        if current['state'] == 'closed':
            print(f'Issue {number} is already closed.')
            continue
        labels = {label['name'].lower() for label in current['labels']}
        if APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels:
            raise ValueError(f'Issue {number} is no longer approved.')
        if any(current.get(key) != snapshot['issue'].get(key) for key in ('body', 'title', 'updated_at')):
            raise ValueError(f'Issue {number} changed during publication; left open for review.')
        if api_list(f'issues/{number}/comments', token) != snapshot['comments']:
            raise ValueError(f'Issue {number} comments changed during publication; left open for review.')
        pending.append(number)
    for number in pending:
        api_json(f'issues/{number}', token, method='PATCH', data={'state': 'closed', 'state_reason': 'completed'})
        print(f'Closed published issue {SOURCE_REPOSITORY}#{number}.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('backup', 'close'))
    parser.add_argument('--manifest', type=Path, required=True)
    parser.add_argument('--website', type=Path, default=Path('.'))
    parser.add_argument('--contrib', type=Path, required=True)
    args = parser.parse_args()
    entries = json.loads(args.manifest.read_text(encoding='utf-8'))
    if args.action == 'backup':
        backup_imports(entries, args.website, args.contrib, feedback_token=os.environ.get('CONTRIB_TOKEN'))
    else:
        token = os.environ.get('CONTRIB_TOKEN')
        if not token:
            parser.error('CONTRIB_TOKEN is required to close published issues.')
        close_imports(entries, args.website, args.contrib, token)


if __name__ == '__main__':
    main()
