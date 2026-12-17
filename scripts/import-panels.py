"""Import approved gallery submissions locally, then close unchanged issues."""

import argparse
from datetime import datetime, timezone
import hashlib
import html
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen

import yaml


ROOT = Path(__file__).resolve().parents[1]
SOURCE_REPOSITORY = 'ranch-hand-robotics/makerpanel_contrib'
SUBMISSION_TEMPLATE = Path('.github/ISSUE_TEMPLATE/submit-panel.yml')
APPROVAL_LABEL = 'approved'
BLOCKING_LABELS = {'pending', 'incomplete', 'rejected', 'nsfw'}
IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.gif', '.webp'}
SAFE_EXTENSIONS = IMAGE_EXTENSIONS | {'.zip', '.pdf', '.scad', '.json', '.txt'}
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_EXPANDED_BYTES = 250 * 1024 * 1024
MAX_MEMBERS = 2000
COVER_FAILURE_REASONS = {
    'cad-compile': 'OpenSCAD could not compile the submitted model. Check its syntax and selected part.',
    'cad-dependencies': 'OpenSCAD reports missing or unreadable dependencies. Include all required SCAD, SVG '
                        'and mesh assets in the uploaded ZIP, preserving their relative paths.',
    'cad-empty': 'The OpenSCAD entry file did not produce a usable nonempty 3D mesh. '
                 'Choose a part that produces 3D geometry rather than a 2D outline or an empty model.',
    'cad-timeout': 'The OpenSCAD model exceeded the cover-rendering time limit. Simplify the model.',
}


class SubmissionError(ValueError):
    """A contributor-fixable validation failure."""


def check_gh_auth():
    try:
        subprocess.run(
            ['gh', 'auth', 'status', '--hostname', 'github.com'],
            capture_output=True, text=True, encoding='utf-8', check=True, timeout=60,
        )
    except FileNotFoundError as error:
        raise RuntimeError('Install GitHub CLI (gh), then run: gh auth login --hostname github.com') from error
    except subprocess.CalledProcessError as error:
        raise RuntimeError('GitHub CLI is not signed in or its credentials have expired. '
                           'Run: gh auth login --hostname github.com') from error


def api_json(path, *, method='GET', data=None):
    command = [
        'gh', 'api', '--hostname', 'github.com', f'repos/{SOURCE_REPOSITORY}/{path}',
        '--method', method, '--header', 'Accept: application/vnd.github+json',
        '--header', 'X-GitHub-Api-Version: 2022-11-28',
    ]
    if data is not None:
        command += ['--input', '-']
    try:
        result = subprocess.run(
            command, input=json.dumps(data) if data is not None else None,
            capture_output=True, text=True, encoding='utf-8', check=True, timeout=60,
        )
    except FileNotFoundError as error:
        raise RuntimeError('Install GitHub CLI (gh), then run: gh auth login --hostname github.com') from error
    except subprocess.CalledProcessError as error:
        raise RuntimeError(
            f'GitHub CLI request failed: {method} {path}. '
            'Check repository permissions and run: gh auth status --hostname github.com'
        ) from error
    return json.loads(result.stdout) if result.stdout.strip() else None


def api_list(path, **query):
    items = []
    page = 1
    while True:
        batch = api_json(f'{path}?{urlencode({**query, "per_page": 100, "page": page})}')
        if not isinstance(batch, list):
            raise ValueError(f'Expected a list from GitHub: {path}')
        items.extend(batch)
        if len(batch) < 100:
            return items
        page += 1


def parse_fields(body):
    fields = {}
    name = None
    lines = []
    for line in body.splitlines():
        if line.startswith('### '):
            if name is not None:
                fields[name] = '\n'.join(lines).strip()
            name, lines = line[4:].strip(), []
        elif name is not None:
            lines.append(line)
    if name is not None:
        fields[name] = '\n'.join(lines).strip()
    return {key: '' if value == '_No response_' else value for key, value in fields.items()}


def first_field(fields, *names):
    return next((fields[name] for name in names if fields.get(name)), '')


def dimension(value, unit):
    if value in (None, ''):
        return None
    match = re.fullmatch(rf'(\d+(?:\.\d+)?)\s*(?:{unit})?', str(value).strip(), re.IGNORECASE)
    if not match:
        raise SubmissionError(f'Invalid {unit} dimension: provide a positive number with an optional {unit} suffix.')
    number = float(match[1])
    if not math.isfinite(number) or number <= 0:
        raise SubmissionError(f'Invalid {unit} dimension: provide a finite positive number.')
    return int(number) if number.is_integer() else number


def publication_checkbox(template):
    try:
        schema = yaml.safe_load(template.read_text(encoding='utf-8'))
        field, = (item for item in schema['body'] if item.get('id') == 'publication_permission')
        option, = field['attributes']['options']
        heading, statement = field['attributes']['label'], option['label']
        if (field['type'] == 'checkboxes' and option.get('required') is True
                and all(isinstance(text, str) and text.strip() for text in (heading, statement))):
            return heading, statement
    except (yaml.YAMLError, KeyError, TypeError, AttributeError, ValueError) as error:
        raise ValueError(f'{template}: expected one required publication_permission checkbox.') from error
    raise ValueError(f'{template}: expected one required publication_permission checkbox.')


def panel_metadata(fields, permission):
    title = first_field(fields, 'Panel Name', 'Device Name')
    license_name = first_field(fields, 'Design license', 'License')
    if not title or not license_name:
        raise SubmissionError('Provide a Panel Name and a design license before publication.')
    content_license = first_field(fields, 'Listing content license')
    if not content_license:
        raise SubmissionError('A Listing content license or explicit publication permission for listing materials is required.')
    heading, statement = permission
    if not re.fullmatch(r'- \[[xX]\] ' + re.escape(statement), fields.get(heading, '')):
        raise SubmissionError(f'The submitter must check the current {heading} confirmation before approval.')
    settings = {}
    if fields.get('Customizer settings'):
        text = fields['Customizer settings'].strip()
        fenced = re.fullmatch(r'```(?:json)?\s*\n(.*?)\n```', text, re.DOTALL)
        try:
            settings = json.loads(fenced[1] if fenced else text)
        except json.JSONDecodeError as error:
            raise SubmissionError('Customizer settings must contain valid JSON; update the settings or clear the field.') from error
        if not isinstance(settings, dict):
            raise SubmissionError('Customizer settings must be a JSON object.')
    category = fields.get('Panel Category') or 'Other'
    if category == 'Other':
        category = fields.get('Custom Category (if "Other" selected)') or category
    design_url = first_field(fields, 'GitHub Repository or Design Files URL')
    buy_url = first_field(fields, 'Purchase Link for your panel (optional)',
                          'Buy Now URL (optional)', 'Purchase URL (optional)', 'Purchase Url')
    for url in (design_url, buy_url):
        try:
            valid = not url or (urlsplit(url).scheme in ('http', 'https') and urlsplit(url).netloc)
        except ValueError as error:
            raise SubmissionError('Design and purchase links must be valid HTTP(S) URLs.') from error
        if not valid:
            raise SubmissionError('Design and purchase links must be valid HTTP(S) URLs.')
    horizontal_pitch = dimension(fields.get('Horizontal Pitch (HP)') or settings.get('horizontalPitch'), 'HP')
    vertical_units = dimension(fields.get('Vertical Units (U)') or settings.get('verticalUnits'), 'U')
    if horizontal_pitch is None or vertical_units is None:
        raise SubmissionError('Provide both HP and U dimensions, directly or in Customizer settings.')
    return {
        'title': title,
        'description': first_field(fields, 'One-line description', 'Tell us about your panel',
                                   'Description and fit checks'),
        'category': category,
        'horizontalPitch': horizontal_pitch,
        'verticalUnits': vertical_units,
        'buy_url': buy_url,
        'design_url': design_url,
        'license': license_name,
        'content_license': content_license,
        'publication_permission': True,
    }


def attachment_urls(text):
    """Include Markdown links, inline HTML images, and bare GitHub upload URLs."""
    urls = []
    for match in re.finditer(r'https://[^\s<>"\')\]]+', text):
        url = html.unescape(match[0])
        parsed = urlsplit(url)
        uploaded = (
            parsed.hostname == 'user-images.githubusercontent.com'
            or parsed.hostname == 'private-user-images.githubusercontent.com'
            or (parsed.hostname == 'github.com' and parsed.path.startswith(('/user-attachments/', '/files/', '/assets/')))
            or (parsed.hostname == 'github.com' and re.match(r'/[^/]+/[^/]+/(?:files|assets)/', parsed.path))
        )
        if uploaded and not parsed.username and not parsed.password and parsed.port in (None, 443) and url not in urls:
            urls.append(url)
    return urls


def download_attachment(url, directory):
    # Attachments are public upload URLs, not API endpoints; never send credentials.
    request = Request(url, headers={'User-Agent': 'MakerPanel-gallery-import'})
    with urlopen(request, timeout=60) as response:
        name = re.split(r'[/\\]', response.headers.get_filename() or unquote(urlsplit(url).path))[-1]
        extension = Path(name).suffix.lower()
        if not extension:
            extension = {
                'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp',
                'image/gif': '.gif', 'application/zip': '.zip',
            }.get(response.headers.get_content_type(), '.bin')
        if extension not in SAFE_EXTENSIONS:
            extension = '.bin'
        filename = hashlib.sha256(url.encode()).hexdigest()[:16] + extension
        destination = directory / filename
        directory.mkdir(parents=True, exist_ok=True)
        with destination.open('wb') as output:
            shutil.copyfileobj(response, output)
    return {'url': url, 'original_name': name, 'file': f'assets/{filename}',
            'sha256': hashlib.sha256(destination.read_bytes()).hexdigest()}


def json_text(value):
    return json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n'


def cover_attachment(fields, attachments):
    text = first_field(fields, 'Cover image', 'Thumbnail Image')
    if not text:
        return None
    urls = attachment_urls(text)
    image = next((item for url in urls for item in attachments
                  if item['url'] == url and Path(item['file']).suffix.lower() in IMAGE_EXTENSIONS), None)
    if image is None:
        raise SubmissionError('Cover image must be an uploaded PNG, JPEG, WebP or GIF; omit it to render from OpenSCAD.')
    return image


def render_page(entry, fields, comments, attachments, archive):
    # Form values are text, not executable website HTML or MkDocs directives.
    parts = ['---', f'title: {json.dumps(entry["title"], ensure_ascii=False)}', '---', '',
             f'<h1>{html.escape(entry["title"])}</h1>', '',
             f'[Original submission]({entry["source_url"]})',
             '', f'<p>Creator: {html.escape(entry["contributor"])}</p>',
             f'<p>Submitted by: {html.escape(entry["submitted_by"])}</p>',
             f'<p>Design license: {html.escape(entry["license"])}</p>',
             f'<p>Listing content license / permission: {html.escape(entry["content_license"])}</p>',
             '', f'[Editable contribution files and PR updates](https://github.com/{SOURCE_REPOSITORY}/tree/main/panels/{entry["slug"]})',
             '', f'[Original issue and comments (JSON)]({archive}/submission.json)', '']
    if entry['thumbnail']:
        relative = entry['thumbnail'].split(f'panels/{entry["slug"]}/', 1)[1]
        parts += [f'![Panel preview]({relative})', '']
    for label, url in (('Design files', entry['design_url']), ('Where to buy', entry['buy_url'])):
        if url:
            parts += [f'<p><a href="{html.escape(url, quote=True)}">{label}</a></p>', '']
    for name, value in fields.items():
        parts += [f'<h2>{html.escape(name)}</h2>', f'<pre>{html.escape(value)}</pre>', '']
    if attachments:
        parts += ['## Submitted attachments', '']
        for item in attachments:
            # Use generated filenames in Markdown; original names remain in the manifest.
            parts += [f'- [{Path(item["file"]).name}]({archive}/{item["file"]})']
        parts += ['', f'[Attachment names, original URLs and checksums]({archive}/attachments.json)', '']
        for item in attachments:
            if Path(item['file']).suffix in IMAGE_EXTENSIONS:
                parts += [f'![Submitted image]({archive}/{item["file"]})', '']
    for comment in comments:
        author = comment['user']['login']
        parts += [f'<h2>Comment by {html.escape(author)}</h2>',
                  f'<pre>{html.escape(comment.get("body") or "")}</pre>', '']
    parts += ['[Back to gallery](../../gallery.md)', '']
    return '\n'.join(parts)


def verify_archive(panel_dir, revision):
    archive_dir = panel_dir / 'submissions' / revision
    manifest = json.loads((archive_dir / 'attachments.json').read_text(encoding='utf-8'))
    required = [panel_dir / 'index.md', archive_dir / 'submission.json']
    required.extend(archive_dir / item['file'] for item in manifest)
    if not all(path.is_file() for path in required):
        raise ValueError(f'Incomplete previous import: {panel_dir.name}')
    snapshot = (archive_dir / 'submission.json').read_text(encoding='utf-8')
    if hashlib.sha256(snapshot.encode()).hexdigest() != revision:
        raise ValueError(f'Corrupt archived submission: {panel_dir.name}')
    for item in manifest:
        if hashlib.sha256((archive_dir / item['file']).read_bytes()).hexdigest() != item['sha256']:
            raise ValueError(f'Corrupt archived attachment: {panel_dir.name}/{item["file"]}')


def import_issues(issues, root, template):
    """Stage an entire batch before touching published files; preserve prior revisions."""
    root = Path(root).resolve()
    permission = publication_checkbox(template)
    gallery_path = root / 'docs/gallery.json'
    payload = json.loads(gallery_path.read_text(encoding='utf-8'))
    if not isinstance(payload, dict) or not isinstance(payload.get('panels'), list):
        raise ValueError('docs/gallery.json must contain a panels list.')
    entries = payload['panels']
    changed = 0
    with tempfile.TemporaryDirectory(prefix='makerpanel-import-', dir=root) as temporary:
        staging = Path(temporary)
        for issue in issues:
            labels = {label['name'].lower() for label in issue['labels']}
            if (issue['state'] != 'open' or 'pull_request' in issue
                    or APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels):
                raise ValueError(f'Issue {issue["number"]} is not an approved panel issue.')
            number = issue['number']
            slug = f'contrib-{number}'
            if (root / 'examples' / slug).exists():
                raise ValueError(f'Example slug collision: {slug}')
            previous = next((entry for entry in entries if entry.get('slug') == slug), {})
            if previous and (previous.get('source_repository') != SOURCE_REPOSITORY
                             or previous.get('issue_number') != number):
                raise ValueError(f'Gallery slug collision: {slug}')
            panel_relative = Path('docs') / 'panels' / slug
            panel_dir = root / panel_relative
            if panel_dir.exists() and not previous:
                raise ValueError(f'Untracked panel directory would be overwritten: {panel_dir}')
            approvals = [
                event for event in api_list(f'issues/{number}/events')
                if event.get('event') == 'labeled'
                and event.get('label', {}).get('name', '').lower() == APPROVAL_LABEL
            ]
            if not approvals:
                raise ValueError(f'Issue {number} has no recorded approval label event.')
            approval = max(approvals, key=lambda event: event['id'])
            if previous.get('approval_id') == approval['id']:
                verify_archive(panel_dir, previous['source_revision'])
                print(f'Already imported approval for issue {number}; later edits require reapproval.')
                continue
            # Do not publish author edits or comments made after maintainer approval.
            if issue['updated_at'] > approval['created_at']:
                raise ValueError(f'Issue {number} changed after approval; review and reapply approved.')
            comments = api_list(f'issues/{number}/comments')
            if any(comment.get('updated_at', comment.get('created_at', '')) > approval['created_at']
                   for comment in comments):
                raise ValueError(f'Issue {number} comments changed after approval; review and reapply approved.')
            snapshot = {'repository': SOURCE_REPOSITORY, 'issue': issue,
                        'comments': comments, 'approval': approval}
            snapshot_text = json_text(snapshot)
            revision = hashlib.sha256(snapshot_text.encode()).hexdigest()
            archive = f'submissions/{revision}'
            fields = parse_fields(issue.get('body') or '')
            metadata = panel_metadata(fields, permission)
            staged_panel = staging / panel_relative
            archive_dir = staged_panel / archive
            archive_dir.mkdir(parents=True)
            texts = [issue.get('body') or '', *(comment.get('body') or '' for comment in comments)]
            urls = list(dict.fromkeys(url for text in texts for url in attachment_urls(text)))
            attachments = [download_attachment(url, archive_dir / 'assets') for url in urls]
            image = cover_attachment(fields, attachments)
            source_url = f'https://github.com/{SOURCE_REPOSITORY}/issues/{number}'
            entry = {
                **previous, **metadata, 'slug': slug,
                'contributor': first_field(fields, 'Creator / rights holder') or issue['user']['login'],
                'submitted_by': issue['user']['login'],
                'panel_url': f'panels/{slug}/index.html',
                'thumbnail': f'panels/{slug}/{archive}/{image["file"]}' if image else '',
                'thumbnail_source': 'uploaded' if image else 'openscad',
                'source_repository': SOURCE_REPOSITORY, 'issue_number': number,
                'source_url': source_url, 'source_revision': revision,
                'approval_id': approval['id'],
                'updated_at': issue['updated_at'],
            }
            (archive_dir / 'submission.json').write_text(snapshot_text, encoding='utf-8')
            (archive_dir / 'attachments.json').write_text(json_text(attachments), encoding='utf-8')
            (staged_panel / 'index.md').write_text(
                render_page(entry, fields, comments, attachments, archive), encoding='utf-8')
            if previous:
                entries[entries.index(previous)] = entry
            else:
                entries.append(entry)
            changed += 1
            print(f'Prepared: {SOURCE_REPOSITORY}#{number} -> {slug}')
        if changed:
            entries.sort(key=lambda entry: str(entry.get('title', '')).lower())
            payload['updated_at'] = datetime.now(timezone.utc).isoformat()
            staged_gallery = staging / 'docs/gallery.json'
            staged_gallery.write_text(json_text(payload), encoding='utf-8')
            for path in staging.rglob('*'):
                if path.is_file() and path != staged_gallery:
                    destination = root / path.relative_to(staging)
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(path, destination)
            os.replace(staged_gallery, gallery_path)
    return changed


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
                f'Too many ZIP members (limit: {MAX_MEMBERS}): {source}')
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
                raise SubmissionError(f'Unsafe ZIP member: {name!r}')
            normalized = str(path).casefold()
            if normalized in seen:
                raise SubmissionError(f'Duplicate ZIP member: {name!r}')
            seen.add(normalized)
            total += member.file_size
            if member.file_size > MAX_FILE_BYTES or total > MAX_EXPANDED_BYTES or member.flag_bits & 1:
                raise SubmissionError(f'Encrypted or oversized ZIP: {source}')
            target = destination.joinpath(*path.parts)
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(member) as content, target.open('xb') as output:
                shutil.copyfileobj(content, output)


def backup_imports(entries, website, contrib):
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
            for item in manifest:
                source = archive / item['file']
                if source.stat().st_size > MAX_FILE_BYTES:
                    raise SubmissionError(f'Attachment exceeds the 50 MiB repository file limit: {source}')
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


def close_imports(entries, website, contrib):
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
        current = api_json(f'issues/{number}')
        if current['state'] == 'closed':
            continue
        labels = {label['name'].lower() for label in current['labels']}
        if APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels:
            raise ValueError(f'Issue {number} is no longer approved.')
        if any(current.get(key) != snapshot['issue'].get(key) for key in ('body', 'title', 'updated_at')):
            raise ValueError(f'Issue {number} changed during import; left open for review.')
        if api_list(f'issues/{number}/comments') != snapshot['comments']:
            raise ValueError(f'Issue {number} comments changed during import; left open for review.')
        pending.append(number)
    for number in pending:
        api_json(f'issues/{number}', method='PATCH', data={'state': 'closed', 'state_reason': 'completed'})
        print(f'Closed imported issue {SOURCE_REPOSITORY}#{number}.')


def prepare_source(fields, attachments, archive, workspace):
    candidates = []
    for item in attachments:
        source = archive / item['file']
        bundle = workspace / source.stem
        if source.suffix.lower() == '.zip':
            explode_zip(source, bundle)
            candidates.extend((path, bundle) for path in bundle.rglob('*')
                              if path.is_file() and path.suffix.lower() == '.scad')
        elif source.suffix.lower() == '.scad':
            bundle.mkdir(parents=True)
            target = bundle / source.name
            shutil.copyfile(source, target)
            candidates.append((target, bundle))
    photo_sources = [(path, bundle) for path, bundle in candidates
                     if path.name == 'photo-fit.scad' and (path.parent / 'traced-object.svg').is_file()]
    hint = fields.get('OpenSCAD entry file', '').strip()
    if hint:
        relative = PurePosixPath(hint)
        if relative.is_absolute() or '..' in relative.parts or '\\' in hint or ':' in hint:
            raise SubmissionError('OpenSCAD entry file must be a relative path inside the submitted ZIP.')
        matches = [(path, bundle) for path, bundle in candidates
                   if path.relative_to(bundle).as_posix() == hint
                   or (path.name == hint and len(candidates) == 1)]
    else:
        matches = photo_sources or candidates
    if len(matches) != 1:
        raise SubmissionError(
            'No unambiguous OpenSCAD model for a cover. Upload a raster Cover image, or attach a '
            'self-contained SCAD/ZIP and specify its OpenSCAD entry file when it contains multiple models.'
        )
    source, bundle = matches[0]
    parameters = {}
    if (source, bundle) in photo_sources:
        parameters = {'part': 'assembly', 'show_object': False}
    return source, parameters


def render_cover(panel, root, workspace, *, input_dir=None):
    workspace.mkdir(parents=True, exist_ok=True)
    catalog = workspace / 'catalog.json'
    catalog.write_text(json_text({'panels': [panel]}), encoding='utf-8')
    output = workspace / 'output'
    args = [
        'node', str(root / 'scripts/thumbnails/generate.mjs'),
        '--catalog', str(catalog), '--output-dir', str(output),
    ]
    if input_dir is not None:
        args += ['--input-dir', str(input_dir)]
    environment = {key: value for key, value in os.environ.items()
                   if key not in ('CONTRIB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN')}
    try:
        subprocess.run(args, cwd=root, env=environment, check=True, timeout=300)
    except subprocess.CalledProcessError:
        report_path = output / 'report.json'
        if report_path.is_file():
            report = json.loads(report_path.read_text(encoding='utf-8'))
            for item in report:
                if (item['slug'] == panel['slug'] and item['status'] == 'failed'
                        and item.get('submissionError') is True):
                    if input_dir is not None:
                        reason = COVER_FAILURE_REASONS.get(
                            item.get('submissionReason'),
                            'The renderer could not produce a cover from the supplied OpenSCAD model within the supported limits.')
                        reason += ' Re-upload the corrected source; alternatively upload a raster Cover image.'
                    else:
                        reason = 'The uploaded Cover image could not be decoded. Re-upload a valid PNG, JPEG, WebP or GIF.'
                    raise SubmissionError(reason) from None
        raise
    rendered = json.loads((output / 'manifest.json').read_text(encoding='utf-8'))['panels'][panel['slug']]
    png = (root / 'docs' / rendered['light']).resolve()
    if not png.is_relative_to(output) or png.read_bytes()[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError(f'Renderer did not produce a PNG cover for {panel["slug"]}')
    return png


def generate_covers(selected, root=Path('.')):
    root = Path(root).resolve()
    gallery_path = root / 'docs/gallery.json'
    gallery = json.loads(gallery_path.read_text(encoding='utf-8'))
    generated = []
    pages = []
    with tempfile.TemporaryDirectory(prefix='panel-cover-', dir=root) as temporary:
        staging = Path(temporary)
        for selected_entry in selected:
            entry = next(item for item in gallery['panels'] if item['slug'] == selected_entry['slug'])
            if entry['source_revision'] != selected_entry['source_revision']:
                raise ValueError(f'Import selection revision mismatch: {entry["slug"]}')
            panel = root / 'docs/panels' / entry['slug']
            verify_archive(panel, entry['source_revision'])
            archive = panel / 'submissions' / entry['source_revision']
            snapshot = json.loads((archive / 'submission.json').read_text(encoding='utf-8'))
            attachments = json.loads((archive / 'attachments.json').read_text(encoding='utf-8'))
            fields = parse_fields(snapshot['issue'].get('body') or '')
            image = cover_attachment(fields, attachments)
            if image:
                entry['thumbnail'] = f'panels/{entry["slug"]}/submissions/{entry["source_revision"]}/{image["file"]}'
                entry['thumbnail_source'] = 'uploaded'
                entry.pop('cover_revision', None)
                entry.pop('cover_sha256', None)
                render_cover({'slug': entry['slug'], 'thumbnail': entry['thumbnail']},
                             root, staging / entry['slug'])
            else:
                cover = panel / 'covers' / f'{entry["source_revision"]}.png'
                cached = (entry.get('thumbnail_source') == 'openscad'
                          and entry.get('cover_revision') == entry['source_revision'] and cover.is_file())
                if cached:
                    digest = hashlib.sha256(cover.read_bytes()).hexdigest()
                    if entry.get('cover_sha256') != digest:
                        raise ValueError(f'Generated cover checksum mismatch: {cover}')
                else:
                    print(f'Rendering OpenSCAD cover: {entry["slug"]}', flush=True)
                    source_dir = staging / entry['slug'] / 'source'
                    source, parameters = prepare_source(fields, attachments, archive, source_dir)
                    render_entry = {
                        'slug': entry['slug'], 'thumbnail': '',
                        'scadFile': source.relative_to(root).as_posix(),
                        'thumbnailParameters': parameters,
                    }
                    png = render_cover(render_entry, root, staging / entry['slug'], input_dir=source_dir)
                    digest = hashlib.sha256(png.read_bytes()).hexdigest()
                    generated.append((png, cover))
                entry['thumbnail'] = cover.relative_to(root / 'docs').as_posix()
                entry['thumbnail_source'] = 'openscad'
                entry['cover_revision'] = entry['source_revision']
                entry['cover_sha256'] = digest
            archive_relative = f'submissions/{entry["source_revision"]}'
            pages.append((panel / 'index.md', render_page(
                entry, fields, snapshot['comments'], attachments, archive_relative)))
        # Do not publish partial cover/catalog updates when any model fails.
        for source, destination in generated:
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
        for destination, content in pages:
            destination.write_text(content, encoding='utf-8')
        gallery_path.write_text(json_text(gallery), encoding='utf-8')


def scan_imports(website, contrib, scanner='gitleaks'):
    targets = [website / 'docs/gallery.json', website / 'docs/panels', contrib / 'panels']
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
                    'from logs to avoid exposing submitted credentials.'
                )
            print(f'Secret scan passed: {target}')


def select_issues(number):
    if number is not None:
        return [api_json(f'issues/{number}')]
    return [
        issue for issue in api_list('issues', state='open', labels=APPROVAL_LABEL)
        if issue['state'] == 'open' and 'pull_request' not in issue
        and not BLOCKING_LABELS & {label['name'].lower() for label in issue['labels']}
    ]


def import_panels(contrib, number, scanner):
    issues = select_issues(number)
    if not issues:
        print('No open, approved submissions to import.')
        return
    if not (contrib / '.git').exists():
        raise ValueError(f'Contribution checkout not found at {contrib}; pass --contrib <path>.')
    import_issues(issues, ROOT, contrib / SUBMISSION_TEMPLATE)
    numbers = {issue['number'] for issue in issues}
    gallery = json.loads((ROOT / 'docs/gallery.json').read_text(encoding='utf-8'))
    entries = [entry for entry in gallery['panels']
               if entry.get('source_repository') == SOURCE_REPOSITORY and entry.get('issue_number') in numbers]
    backup_imports(entries, ROOT, contrib)
    if scanner:
        scan_imports(ROOT, contrib, scanner)
    else:
        print('No secret scan configured. Review imported files for credentials before pushing.', file=sys.stderr)
    generate_covers(entries, ROOT)
    if scanner:
        scan_imports(ROOT, contrib, scanner)
    close_imports(entries, ROOT, contrib)
    print('Review and push the local changes in both checkouts when ready.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--issue', type=int, help='Import one open, approved contribution issue.')
    parser.add_argument('--contrib', type=Path, default=ROOT.parent / 'makerpanel_contrib',
                        help='Local contribution checkout (default: sibling makerpanel_contrib).')
    parser.add_argument('--scanner', default=os.environ.get('GITLEAKS_BIN'),
                        help='Opt in to secret scanning with Gitleaks 8.30.1 (or set GITLEAKS_BIN).')
    args = parser.parse_args()
    if args.issue is not None and args.issue <= 0:
        parser.error('--issue must be positive.')
    check_gh_auth()
    if args.scanner:
        try:
            version = subprocess.check_output([args.scanner, 'version'], text=True, timeout=60)
        except FileNotFoundError as error:
            raise RuntimeError('Configured Gitleaks executable not found; check --scanner or GITLEAKS_BIN.') from error
        if version.strip().removeprefix('v') != '8.30.1':
            parser.error('Optional secret scanning requires Gitleaks 8.30.1.')
    import_panels(args.contrib.resolve(), args.issue, args.scanner)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print(f'Panel import stopped: {error}', file=sys.stderr)
        sys.exit(1)
