# Copyright (c) 2026 Ranch Hand Robotics, LLC.
# SPDX-License-Identifier: MIT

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
import runpy
import shutil
import stat
import subprocess
import sys
import tempfile
import unicodedata
import zipfile
from urllib.parse import quote, unquote, urlencode, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

import yaml

ROOT = Path(__file__).resolve().parents[1]
normalize_purchase_items = runpy.run_path(str(ROOT / '.github/hooks.py'))['normalize_purchase_items']
SOURCE_REPOSITORY = 'ranch-hand-robotics/makerpanel_contrib'
APPROVAL_LABEL = 'approved'
BLOCKING_LABELS = {'pending', 'incomplete', 'rejected', 'nsfw'}
IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.gif', '.webp'}
SAFE_EXTENSIONS = IMAGE_EXTENSIONS | {'.zip', '.scad', '.svg'}
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_EXPANDED_BYTES = 250 * 1024 * 1024
MAX_MEMBERS = 2000
COVER_FAILURE_REASONS = {
    'cad-compile': 'OpenSCAD could not compile the submitted model. Check its syntax and selected part.',
    'cad-dependencies': 'OpenSCAD reports missing or unreadable dependencies. Use shared MakerPanel '
                        'libraries and place the SVG outline beside the entry SCAD.',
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
    return gh_api_json(f'repos/{SOURCE_REPOSITORY}/{path}', method=method, data=data, headers=[
        '--header', 'Accept: application/vnd.github+json',
        '--header', 'X-GitHub-Api-Version: 2022-11-28',
    ])


def gh_api_json(endpoint, *, method, data=None, headers=()):
    command = ['gh', 'api', '--hostname', 'github.com', endpoint, '--method', method, *headers]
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
            f'GitHub CLI request failed: {method} {endpoint}. '
            'Check repository permissions and run: gh auth status --hostname github.com'
        ) from error
    return json.loads(result.stdout) if result.stdout.strip() else None


def issue_edited_at(number):
    owner, repository = SOURCE_REPOSITORY.split('/')
    response = gh_api_json('graphql', method='POST', data={
        'query': (
            'query($owner: String!, $repository: String!, $number: Int!) { '
            'repository(owner: $owner, name: $repository) { issue(number: $number) { lastEditedAt } } }'
        ),
        'variables': {'owner': owner, 'repository': repository, 'number': number},
    })
    try:
        edited_at = response['data']['repository']['issue']['lastEditedAt']
    except (KeyError, TypeError) as error:
        raise ValueError(f'Could not verify when issue {number} was last edited.') from error
    if edited_at is not None and not isinstance(edited_at, str):
        raise ValueError(f'Could not verify when issue {number} was last edited.')
    return edited_at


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


def panel_metadata(fields):
    title = first_field(fields, 'Panel Name', 'Device Name')
    license_name = first_field(fields, 'Design license', 'License')
    if not title or not license_name:
        raise SubmissionError('Provide a Panel Name and a design license before publication.')
    content_license = first_field(fields, 'Listing content license')
    if not re.fullmatch(r'[-*+][ \t]+\[[xX]\][ \t]+\S[^\r\n]*', fields.get('Publication permission', '')):
        raise SubmissionError('The submitter must check the Publication permission box before approval.')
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
    items_text = fields.get('Other items needed', '').strip()
    items = []
    if items_text:
        fenced = re.fullmatch(r'```(?:ya?ml)?\s*\n(.*?)\n```', items_text, re.DOTALL)
        try:
            items = normalize_purchase_items(
                yaml.safe_load(fenced[1] if fenced else items_text), 'Other items needed')
        except (yaml.YAMLError, ValueError) as error:
            raise SubmissionError(f'Invalid Other items needed: {error}') from error
    return {
        'title': title,
        'description': first_field(fields, 'One-line description', 'Tell us about your panel',
                                   'Description and fit checks'),
        'category': category,
        'horizontalPitch': horizontal_pitch,
        'verticalUnits': vertical_units,
        'buy_url': buy_url,
        'otherItemsNeeded': items,
        'design_url': design_url,
        'license': license_name,
        'content_license': content_license or 'MakerPanel may publish and archive the listing description, photos, and previews.',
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
                'image/gif': '.gif', 'image/svg+xml': '.svg', 'application/zip': '.zip',
            }.get(response.headers.get_content_type(), '.bin')
        if extension not in SAFE_EXTENSIONS:
            extension = '.bin'
        filename = hashlib.sha256(url.encode()).hexdigest()[:16] + extension
        destination = directory / filename
        directory.mkdir(parents=True, exist_ok=True)
        total = 0
        with destination.open('wb') as output:
            while chunk := response.read(1024 * 1024):
                total += len(chunk)
                if total > MAX_FILE_BYTES:
                    raise SubmissionError('An uploaded attachment exceeds the 50 MiB limit.')
                output.write(chunk)
    return {'url': url, 'original_name': name, 'file': f'assets/{filename}'}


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


def contribution_slug(title, taken):
    normalized = unicodedata.normalize('NFC', title.lower())
    name = re.sub(r'[\W_]+', '-', normalized).strip('-')[:50].rstrip('-') or 'panel'
    if re.fullmatch(r'con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3]', name):
        name += '-panel'
    candidate, suffix = name, 2
    while candidate.casefold() in taken:
        candidate = f'{name}-{suffix}'
        suffix += 1
    taken.add(candidate.casefold())
    return candidate


def verify_import(entry, root):
    files = [root / 'docs' / entry['thumbnail']]
    if entry.get('thumbnailDark'):
        files.append(root / 'docs' / entry['thumbnailDark'])
    if entry.get('scadFile'):
        files.append(root / entry['scadFile'])
        files.extend(root / path for path in entry.get('scadAssets', []))
    for path in files:
        if not path.is_file():
            raise ValueError(f'Missing imported file: {path}')


def submission_digest(issue, comments, approval_id, source_updated_at):
    source = {
        # Preserve existing revision hashes without treating later metadata updates as content changes.
        'issue': [issue['number'], issue.get('title'), issue.get('body'), source_updated_at],
        'submitter': issue['user']['login'],
        'comments': [
            [comment['user']['login'], *(comment.get(key) for key in ('id', 'body', 'created_at', 'updated_at'))]
            for comment in comments
        ],
        'approval': approval_id,
    }
    return hashlib.sha256(json_text(source).encode()).hexdigest()


def import_issues(issues, root, scanner=None):
    """Prepare and validate the whole batch before writing gallery files."""
    root = Path(root).resolve()
    gallery_path = root / 'docs/gallery.json'
    payload = json.loads(gallery_path.read_text(encoding='utf-8'))
    if not isinstance(payload, dict) or not isinstance(payload.get('panels'), list):
        raise ValueError('docs/gallery.json must contain a panels list.')
    entries = payload['panels']
    taken = {entry['slug'].casefold() for entry in entries if entry.get('slug')}
    contrib = root / 'docs/contrib'
    for directory in (contrib, root / 'examples'):
        if directory.exists():
            taken.update(path.name.casefold() for path in directory.iterdir())
    selected, obsolete = [], []
    reused = False
    cache = root / '.cache' / 'thumbnails'
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='panel-import-', dir=cache) as temporary:
        staging = Path(temporary)
        published = staging / 'published'
        for issue in issues:
            labels = {label['name'].lower() for label in issue['labels']}
            if (issue['state'] != 'open' or 'pull_request' in issue
                    or APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels):
                raise ValueError(f'Issue {issue["number"]} is not an approved panel issue.')
            number = issue['number']
            previous = next((entry for entry in entries
                             if entry.get('source_repository') == SOURCE_REPOSITORY
                             and entry.get('issue_number') == number), {})
            events = api_list(f'issues/{number}/events')
            approvals = [
                event for event in events
                if event.get('event') == 'labeled'
                and event.get('label', {}).get('name', '').lower() == APPROVAL_LABEL
            ]
            if not approvals:
                raise ValueError(f'Issue {number} has no recorded approval label event.')
            approval = max(approvals, key=lambda event: event['id'])
            comments = api_list(f'issues/{number}/comments')
            fields = parse_fields(issue.get('body') or '')
            if previous.get('approval_id') == approval['id']:
                revision = submission_digest(issue, comments, approval['id'], previous['updated_at'])
                if revision != previous['source_revision']:
                    raise ValueError(f'Issue {number} changed after import; review and reapply approved.')
                if previous.get('thumbnail', '').startswith('contrib/'):
                    verify_import(previous, root)
                    selected.append(previous)
                    reused = True
                    print(f'Already imported approval for issue {number}.')
                    continue
            # Do not publish author edits or comments made after maintainer approval.
            edited_at = issue_edited_at(number) if issue['updated_at'] > approval['created_at'] else None
            renamed = any(event['event'] == 'renamed' and event['id'] > approval['id'] for event in events)
            if renamed or (edited_at and edited_at > approval['created_at']):
                detail = 'title changed' if renamed else f'GitHub recorded a content edit at {edited_at}'
                raise ValueError(f'Issue {number} changed after approval ({detail}); review and reapply approved.')
            if any(comment.get('updated_at', comment.get('created_at', '')) > approval['created_at']
                   for comment in comments):
                raise ValueError(f'Issue {number} comments changed after approval; review and reapply approved.')
            source_updated_at = previous['updated_at'] if previous.get('approval_id') == approval['id'] else issue['updated_at']
            revision = submission_digest(issue, comments, approval['id'], source_updated_at)
            metadata = panel_metadata(fields)
            slug = previous['slug'] if previous else contribution_slug(metadata['title'], taken)
            panel_relative = Path('docs/contrib') / slug
            staged_panel = published / panel_relative
            staged_panel.mkdir(parents=True)
            workspace = staging / slug
            texts = [issue.get('body') or '', *(comment.get('body') or '' for comment in comments)]
            urls = list(dict.fromkeys(url for text in texts for url in attachment_urls(text)))
            attachments = [download_attachment(url, workspace / 'assets') for url in urls]
            image = cover_attachment(fields, attachments)
            source_url = f'https://github.com/{SOURCE_REPOSITORY}/issues/{number}'
            entry = {
                **previous, **metadata, 'slug': slug,
                'contributor': first_field(fields, 'Creator / rights holder') or issue['user']['login'],
                'submitted_by': issue['user']['login'],
                'panel_url': source_url,
                'thumbnail': (panel_relative.relative_to('docs') / 'cover.png').as_posix(),
                'thumbnail_source': 'uploaded' if image else 'openscad',
                'source_repository': SOURCE_REPOSITORY, 'issue_number': number,
                'source_url': source_url, 'source_revision': revision,
                'approval_id': approval['id'],
                'updated_at': source_updated_at,
            }
            for key in ('cover_revision', 'cover_sha256', 'scadFile', 'scadAssets',
                        'thumbnailParameters', 'thumbnailDark'):
                entry.pop(key, None)
            model, parameters = prepare_source(fields, attachments, workspace, workspace / 'extract',
                                               required=image is None)
            if model is not None:
                outline = stage_model(model, staged_panel, root)
                entry['scadFile'] = (panel_relative / 'panel.scad').as_posix()
                if outline:
                    entry['scadAssets'] = [(panel_relative / 'outline.svg').as_posix()]
            if image:
                thumbnail = Path(os.path.relpath(workspace / image['file'], root / 'docs')).as_posix()
                covers = render_cover({'slug': slug, 'thumbnail': thumbnail}, root, workspace / 'image')
            else:
                print(f'Rendering OpenSCAD cover for issue {number}.', flush=True)
                if parameters:
                    entry['thumbnailParameters'] = parameters
                covers = render_cover({
                    'slug': slug, 'thumbnail': '',
                    'scadFile': (staged_panel / 'panel.scad').relative_to(root).as_posix(),
                    'thumbnailParameters': parameters,
                }, root, workspace / 'render', input_dir=staged_panel)
                entry['thumbnailDark'] = (panel_relative.relative_to('docs') / 'cover-dark.png').as_posix()
                shutil.copyfile(covers['dark'], staged_panel / 'cover-dark.png')
            shutil.copyfile(covers['light'], staged_panel / 'cover.png')
            if previous.get('thumbnail', '').startswith('contrib/'):
                dark_cover = root / panel_relative / 'cover-dark.png'
                if previous.get('thumbnailDark') and not entry.get('thumbnailDark') and dark_cover.is_file():
                    obsolete.append(dark_cover)
                old_model_files = {previous.get('scadFile'), *previous.get('scadAssets', [])}
                for name in ('panel.scad', 'outline.svg'):
                    if ((panel_relative / name).as_posix() in old_model_files
                            and (root / panel_relative / name).is_file() and not (staged_panel / name).is_file()):
                        obsolete.append(root / panel_relative / name)
            if previous:
                entries[entries.index(previous)] = entry
            else:
                entries.append(entry)
            selected.append(entry)
            print(f'Prepared: {SOURCE_REPOSITORY}#{number} -> {quote(slug)}')
        if scanner and reused:
            scan_imports(gallery_path, contrib, scanner)
        if published.exists():
            entries.sort(key=lambda entry: str(entry.get('title', '')).lower())
            payload['updated_at'] = datetime.now(timezone.utc).isoformat()
            staged_gallery = published / 'docs/gallery.json'
            staged_gallery.write_text(json_text(payload), encoding='utf-8')
            if scanner:
                scan_imports(staged_gallery, published / 'docs/contrib', scanner)
            for path in published.rglob('*'):
                if path.is_file() and path != staged_gallery:
                    destination = root / path.relative_to(published)
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(path, destination)
            os.replace(staged_gallery, gallery_path)
            for path in obsolete:
                path.unlink()
    return selected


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


def close_imports(entries, website):
    pending = []
    for entry in entries:
        verify_import(entry, website)
        number = entry['issue_number']
        current = api_json(f'issues/{number}')
        if current['state'] == 'closed':
            continue
        labels = {label['name'].lower() for label in current['labels']}
        if APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels:
            raise ValueError(f'Issue {number} is no longer approved.')
        comments = api_list(f'issues/{number}/comments')
        revision = submission_digest(current, comments, entry['approval_id'], entry['updated_at'])
        if revision != entry['source_revision']:
            raise ValueError(f'Issue {number} or its comments changed during import; left open for review.')
        pending.append(number)
    for number in pending:
        api_json(f'issues/{number}', method='PATCH', data={'state': 'closed', 'state_reason': 'completed'})
        print(f'Closed imported issue {SOURCE_REPOSITORY}#{number}.')


def prepare_source(fields, attachments, archive, workspace, *, required):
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
            target = bundle / Path(item['original_name']).name
            shutil.copyfile(source, target)
            candidates.append((target, bundle))
            for item in attachments:
                if Path(item['file']).suffix == '.svg':
                    shutil.copyfile(archive / item['file'], bundle / item['original_name'])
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
    if not candidates and not hint and not required:
        return None, {}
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


def stage_model(source, destination, root):
    svg_files = [path for path in source.parent.iterdir() if path.is_file() and path.suffix.lower() == '.svg']
    if len(svg_files) > 1:
        raise SubmissionError('Place at most one SVG beside the OpenSCAD entry file.')
    outline = svg_files[0] if svg_files else None
    aliases = {'photo-fit-clamshell.scad': 'features/photo-fit/clamshell.scad',
               'photo-fit-tiles.scad': 'features/photo-fit/tiles.scad'}

    def rewrite(match):
        token, directive, reference = match[0], match[1], match[2]
        if directive:
            reference = reference.strip()
            dependency = aliases.get(reference, reference if '/' in reference else f'makerpanel/{reference}')
            if (not re.fullmatch(r'(?:makerpanel|features/photo-fit)/[\w-]+\.scad', dependency)
                    or not (root / dependency).is_file()):
                raise SubmissionError(f'OpenSCAD include <{reference}> is not a shared MakerPanel library.')
            return f'{directive} <{dependency}>'
        if outline and token in (f'"{outline.name}"', f'"./{outline.name}"'):
            return '"outline.svg"'
        return token

    source_text = re.sub(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*[\s\S]*?\*/|\b(include|use)\s*<([^>]+)>',
                         rewrite, source.read_text(encoding='utf-8'))
    (destination / 'panel.scad').write_text(source_text, encoding='utf-8')
    if outline:
        copy_outline(outline, destination / 'outline.svg')
    return outline is not None


def copy_outline(source, destination):
    text = source.read_text(encoding='utf-8-sig')
    if re.search(r'<!DOCTYPE|<\?(?!xml\s)', text, re.I):
        raise SubmissionError('The SVG must contain only passive vector geometry.')
    try:
        svg = ElementTree.fromstring(text)
    except ElementTree.ParseError as error:
        raise SubmissionError('The submitted SVG is not valid XML.') from error
    namespace = '{http://www.w3.org/2000/svg}'
    elements = {'svg', 'g', 'path', 'polygon', 'polyline', 'rect', 'circle', 'ellipse', 'line', 'title', 'desc'}
    attributes = {
        'width', 'height', 'viewBox', 'preserveAspectRatio', 'version', 'id', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
        'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'transform', 'fill', 'fill-rule', 'stroke', 'stroke-width',
        'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity',
    }
    if svg.tag != namespace + 'svg' or any(
        not element.tag.startswith(namespace) or element.tag.removeprefix(namespace) not in elements
        or any(name not in attributes or re.search(r'url\s*\(', value, re.I)
               for name, value in element.attrib.items())
        for element in svg.iter()
    ):
        raise SubmissionError('The SVG must contain only passive vector geometry.')
    ElementTree.register_namespace('', namespace[1:-1])
    ElementTree.ElementTree(svg).write(destination, encoding='utf-8')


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
                            'The renderer could not render the supplied OpenSCAD model within the supported limits.')
                        reason += ' Re-upload corrected source, or supply a raster cover.'
                    else:
                        reason = 'The uploaded Cover image could not be decoded. Re-upload a valid PNG, JPEG, WebP or GIF.'
                    raise SubmissionError(reason) from None
        raise
    rendered = json.loads((output / 'manifest.json').read_text(encoding='utf-8'))['panels'][panel['slug']]
    covers = {}
    for theme in ('light', 'dark') if input_dir is not None else ('light',):
        png = (root / 'docs' / rendered[theme]).resolve()
        if not png.is_relative_to(output) or png.read_bytes()[:8] != b'\x89PNG\r\n\x1a\n':
            raise ValueError(f'Renderer did not produce a {theme} PNG cover for {panel["slug"]}')
        covers[theme] = png
    return covers


def scan_imports(gallery, assets, scanner='gitleaks'):
    with tempfile.TemporaryDirectory(prefix='panel-secret-scan-') as temporary:
        config = Path(temporary) / 'gitleaks.toml'
        config.write_text('[extend]\nuseDefault = true\n', encoding='utf-8')
        for target in (gallery, assets):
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


def import_panels(number, scanner):
    issues = select_issues(number)
    if not issues:
        print('No open, approved submissions to import.')
        return
    if not scanner:
        print('No secret scan configured. Review imported files for credentials before pushing.', file=sys.stderr)
    entries = import_issues(issues, ROOT, scanner)
    close_imports(entries, ROOT)
    print('Review and push the local changes when ready.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--issue', type=int, help='Import one open, approved contribution issue.')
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
    import_panels(args.issue, args.scanner)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print(f'Panel import stopped: {error}', file=sys.stderr)
        sys.exit(1)
