"""Generate durable gallery covers from approved, archived OpenSCAD submissions."""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tempfile

from import_approved_panels import (
    SubmissionError, cover_attachment, json_text, parse_fields, render_page, submission_feedback, verify_archive,
)
from publish_panel_imports import explode_zip


COVER_FAILURE_REASONS = {
    'cad-compile': 'OpenSCAD could not compile the submitted model. Check its syntax and selected part.',
    'cad-dependencies': 'OpenSCAD reports missing or unreadable dependencies. Include all required SCAD, SVG '
                        'and mesh assets in the uploaded ZIP, preserving their relative paths.',
    'cad-empty': 'The OpenSCAD entry file did not produce a usable nonempty 3D mesh. '
                 'Choose a part that produces 3D geometry rather than a 2D outline or an empty model.',
    'cad-timeout': 'The OpenSCAD model exceeded the cover-rendering time limit. Simplify the model.',
}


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
                            'CI could not render a cover from the supplied OpenSCAD model within the supported limits.')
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


def generate_covers(manifest_path, root=Path('.'), *, feedback_token=None):
    root = Path(root).resolve()
    manifest_path = Path(manifest_path).resolve()
    selected = json.loads(manifest_path.read_text(encoding='utf-8'))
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
            with submission_feedback(snapshot['issue'], feedback_token):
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
            selected_entry.update(entry)
        # Do not publish partial cover/catalog updates when any model fails.
        for source, destination in generated:
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
        for destination, content in pages:
            destination.write_text(content, encoding='utf-8')
        gallery_path.write_text(json_text(gallery), encoding='utf-8')
        manifest_path.write_text(json_text(selected), encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, required=True)
    args = parser.parse_args()
    generate_covers(args.manifest, feedback_token=os.environ.get('CONTRIB_TOKEN'))


if __name__ == '__main__':
    main()
