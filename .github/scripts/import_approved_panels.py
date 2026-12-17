"""Import approved public contribution issues without executing submitted files."""

import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen


SOURCE_REPOSITORY = 'ranch-hand-robotics/makerpanel_contrib'
API_ROOT = f'https://api.github.com/repos/{SOURCE_REPOSITORY}'
APPROVAL_LABEL = 'approved'
BLOCKING_LABELS = {'pending', 'incomplete', 'rejected', 'nsfw'}
IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.gif', '.webp'}
SAFE_EXTENSIONS = IMAGE_EXTENSIONS | {'.zip', '.pdf', '.scad', '.json', '.txt'}
PUBLICATION_PERMISSION = (
    'I own the submitted material or have permission to submit it, and authorize MakerPanel '
    'to publish and archive it under the stated licenses and permissions. '
    'Third-party files retain their original licenses and notices.'
)


class SubmissionError(ValueError):
    """A contributor-fixable validation failure with a safe public explanation."""

    def __init__(self, message, *, public_reason=None):
        super().__init__(message)
        self.public_reason = public_reason or message


def api_json(path, token, *, method='GET', data=None):
    request = Request(f'{API_ROOT}/{path}', method=method,
                      data=json.dumps(data).encode() if data is not None else None, headers={
        'Authorization': f'Bearer {token}',
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MakerPanel-gallery-import',
        'Content-Type': 'application/json',
    })
    with urlopen(request, timeout=60) as response:
        if response.status == 204:
            return None
        return json.load(response)


def api_list(path, token, **query):
    items = []
    page = 1
    while True:
        batch = api_json(f'{path}?{urlencode({**query, "per_page": 100, "page": page})}', token)
        if not isinstance(batch, list):
            raise ValueError(f'Expected a list from GitHub: {path}')
        items.extend(batch)
        if len(batch) < 100:
            return items
        page += 1


def mark_incomplete(issue, reason, token):
    number = issue['number']
    current = api_json(f'issues/{number}', token)
    if (current['state'] != 'open' or 'pull_request' in current
            or any(current.get(key) != issue.get(key) for key in ('body', 'title', 'updated_at'))):
        raise RuntimeError(f'Issue {number} changed during validation; left for maintainer review.')
    labels = {label['name'].lower() for label in current['labels']}
    if APPROVAL_LABEL not in labels or BLOCKING_LABELS & labels:
        raise RuntimeError(f'Issue {number} is no longer approved; left for maintainer review.')
    fingerprint = hashlib.sha256(json_text({
        'body': issue.get('body'), 'title': issue.get('title'), 'reason': reason,
    }).encode()).hexdigest()
    comment = (
        f'<!-- makerpanel-incomplete:{fingerprint} -->\n'
        'This submission cannot be published yet and has been marked **incomplete**.\n\n'
        f'{reason}\n\n'
        'Please update this issue or its attachments, then ask a maintainer to review it again. '
        'After the changes are checked, a maintainer must remove `incomplete` and reapply `approved`. '
        'The issue remains open; this is a request for changes, not a rejection.'
    )
    comments = api_list(f'issues/{number}/comments', token)
    # Block publication before commenting; never replace unrelated moderation labels.
    api_json(f'issues/{number}/labels', token, method='POST', data={'labels': ['incomplete']})
    if not any(item.get('body') == comment for item in comments):
        api_json(f'issues/{number}/comments', token, method='POST', data={'body': comment})
    api_json(f'issues/{number}/labels/{APPROVAL_LABEL}', token, method='DELETE')
    print(f'Marked {SOURCE_REPOSITORY}#{number} incomplete; maintainer reapproval is required.')


@contextmanager
def submission_feedback(issue, token):
    try:
        yield
    except SubmissionError as error:
        if token:
            mark_incomplete(issue, error.public_reason, token)
        raise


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
    if not content_license:
        raise SubmissionError('A Listing content license or explicit publication permission for listing materials is required.')
    if not re.fullmatch(r'- \[[xX]\] ' + re.escape(PUBLICATION_PERMISSION),
                        fields.get('Publication permission', '')):
        raise SubmissionError('The submitter must check the Publication permission confirmation before approval.')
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
    # Never send the API credential to an attachment host, and never extract archives.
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


def import_issues(issues, token, root=Path('.'), *, feedback_token=None):
    """Stage an entire batch before touching published files; preserve prior revisions."""
    root = Path(root).resolve()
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
                event for event in api_list(f'issues/{number}/events', token)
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
            comments = api_list(f'issues/{number}/comments', token)
            if any(comment.get('updated_at', comment.get('created_at', '')) > approval['created_at']
                   for comment in comments):
                raise ValueError(f'Issue {number} comments changed after approval; review and reapply approved.')
            snapshot = {'repository': SOURCE_REPOSITORY, 'issue': issue,
                        'comments': comments, 'approval': approval}
            snapshot_text = json_text(snapshot)
            revision = hashlib.sha256(snapshot_text.encode()).hexdigest()
            archive = f'submissions/{revision}'
            fields = parse_fields(issue.get('body') or '')
            with submission_feedback(issue, feedback_token):
                metadata = panel_metadata(fields)
            staged_panel = staging / panel_relative
            archive_dir = staged_panel / archive
            archive_dir.mkdir(parents=True)
            texts = [issue.get('body') or '', *(comment.get('body') or '' for comment in comments)]
            with submission_feedback(issue, feedback_token):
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--issue', type=int, help='Import one approved contribution issue instead of polling all issues.')
    parser.add_argument('--manifest', type=Path, help='Write selected imports for backup and post-deployment closure.')
    args = parser.parse_args()
    token = os.environ.get('GITHUB_TOKEN')
    if not token:
        parser.error('GITHUB_TOKEN is required to read contribution issues.')
    if args.issue is not None and args.issue <= 0:
        parser.error('--issue must be a positive issue number.')
    if args.issue is not None:
        issues = [api_json(f'issues/{args.issue}', token)]
    else:
        issues = []
        for issue in api_list('issues', token, state='open', labels=APPROVAL_LABEL):
            if issue['state'] != 'open' or 'pull_request' in issue:
                continue
            blocked = BLOCKING_LABELS & {label['name'].lower() for label in issue['labels']}
            if blocked:
                print(f'Skipping issue {issue["number"]}: blocking labels {sorted(blocked)}')
                continue
            issues.append(issue)
    count = import_issues(issues, token, feedback_token=os.environ.get('CONTRIB_TOKEN'))
    if args.manifest:
        entries = json.loads(Path('docs/gallery.json').read_text(encoding='utf-8'))['panels']
        selected = [
            next(entry for entry in entries if entry.get('source_repository') == SOURCE_REPOSITORY
                 and entry.get('issue_number') == issue['number'])
            for issue in issues
        ]
        args.manifest.write_text(json_text(selected), encoding='utf-8')
        print(f'Selected {len(selected)} submission(s) for backup and deployment.')
    print(f'Imported {count} approved submission(s).')


if __name__ == '__main__':
    main()
