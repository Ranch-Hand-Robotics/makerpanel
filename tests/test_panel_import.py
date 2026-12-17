"""Exercise approved contribution imports using isolated galleries and fake GitHub responses."""

import copy
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import secrets
import shutil
import string
import subprocess
import tempfile
import unittest
import sys
import zipfile
from unittest.mock import patch
from email.message import Message

import yaml
from mkdocs.commands.build import build
from mkdocs.config import load_config


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('panel_import', ROOT / '.github/scripts/import_approved_panels.py')
importer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(importer)
SCAN_SPEC = importlib.util.spec_from_file_location('scan_imports', ROOT / '.github/scripts/scan_panel_imports.py')
scanner = importlib.util.module_from_spec(SCAN_SPEC)
SCAN_SPEC.loader.exec_module(scanner)
with patch.dict(sys.modules, {'import_approved_panels': importer}):
    PUBLISH_SPEC = importlib.util.spec_from_file_location('publish_imports', ROOT / '.github/scripts/publish_panel_imports.py')
    publisher = importlib.util.module_from_spec(PUBLISH_SPEC)
    PUBLISH_SPEC.loader.exec_module(publisher)
with patch.dict(sys.modules, {'import_approved_panels': importer, 'publish_panel_imports': publisher}):
    COVER_SPEC = importlib.util.spec_from_file_location('panel_covers', ROOT / '.github/scripts/generate_panel_covers.py')
    covers = importlib.util.module_from_spec(COVER_SPEC)
    COVER_SPEC.loader.exec_module(covers)
HOOK_SPEC = importlib.util.spec_from_file_location('import_gallery_hooks', ROOT / '.github/hooks.py')
hooks = importlib.util.module_from_spec(HOOK_SPEC)
HOOK_SPEC.loader.exec_module(hooks)

UPLOAD = 'https://github.com/user-attachments/assets/1234'
ZIP = 'https://github.com/user-attachments/assets/42'
COMMENT_IMAGE = 'https://user-images.githubusercontent.com/12/other.jpg'
PUBLICATION_FIELDS = {
    'Listing content license': 'CC-BY-4.0; photos by maker.',
    'Publication permission': (
        '- [X] I own the submitted material or have permission to submit it, and authorize MakerPanel '
        'to publish and archive it under the stated licenses and permissions. '
        'Third-party files retain their original licenses and notices.'
    ),
}


def form(**fields):
    return '\n\n'.join(f'### {name}\n\n{value}' for name, value in fields.items())


def issue(number=1, **fields):
    return {
        'number': number, 'state': 'open', 'title': '[Panel] Example', 'user': {'login': 'maker'},
        'body': form(**{
            'Panel Name': 'Panel: "one"', 'One-line description': 'A useful panel',
            'Panel Category': 'Other', 'Custom Category (if "Other" selected)': 'Tools',
            'Horizontal Pitch (HP)': '12 HP', 'Vertical Units (U)': '1.5 U',
            'Tell us about your panel': 'First paragraph.\n\nSecond paragraph.',
            'License': 'CC-BY-SA-4.0', 'Thumbnail Image': f'<img src="{UPLOAD}">',
            'Extra future field': 'Keep this too.', **PUBLICATION_FIELDS, **fields,
        }),
        'labels': [{'name': 'approved'}], 'updated_at': '2026-12-15T12:00:00Z',
        'html_url': f'https://github.com/{importer.SOURCE_REPOSITORY}/issues/{number}',
    }


class PanelImportTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / 'docs').mkdir()
        self.gallery = self.root / 'docs/gallery.json'
        self.original = {'version': 1, 'custom': 'keep', 'panels': [
            {'slug': 'existing', 'title': 'Existing', 'extra': 'untouched'},
        ]}
        self.gallery.write_text(json.dumps(self.original), encoding='utf-8')
        self.comments = [{
            'id': 100, 'user': {'login': 'reviewer'}, 'body': f'Fit checked.\n\n![Other]({COMMENT_IMAGE})',
        }]
        self.approval = {'id': 10, 'event': 'labeled', 'label': {'name': 'approved'},
                         'created_at': '2026-12-15T12:00:00Z', 'actor': {'login': 'maintainer'}}
        self.api_list = importer.api_list
        patcher = patch.object(importer, 'api_list', side_effect=lambda path, token:
                               copy.deepcopy([self.approval] if path.endswith('/events') else self.comments))
        patcher.start()
        self.addCleanup(patcher.stop)

        def fake_open(request, timeout):
            self.assertNotIn('Authorization', request.headers)
            response = io.BytesIO(b'ZIP source bytes' if request.full_url == ZIP else b'image bytes')
            response.headers = Message()
            response.headers['Content-Type'] = 'image/png'
            if request.full_url == ZIP:
                response.headers['Content-Type'] = 'application/octet-stream'
                response.headers['Content-Disposition'] = 'attachment; filename="design.zip"'
            return response

        patcher = patch.object(importer, 'urlopen', side_effect=fake_open)
        self.downloads = patcher.start()
        self.addCleanup(patcher.stop)

    def run_import(self, *issues):
        return importer.import_issues(issues, 'test-api-token', self.root)

    def entry(self):
        return next(entry for entry in json.loads(self.gallery.read_text(encoding='utf-8'))['panels']
                    if entry['slug'] == 'contrib-1')

    def archive(self, entry):
        return self.root / 'docs/panels' / entry['slug'] / 'submissions' / entry['source_revision']

    def test_standard_form_preserves_fields_comments_uploads_and_existing_gallery(self):
        submission = issue()
        self.assertEqual(self.run_import(submission), 1)
        entry = self.entry()
        self.assertEqual((entry['horizontalPitch'], entry['verticalUnits']), (12, 1.5))
        self.assertEqual((entry['title'], entry['category'], entry['license']),
                         ('Panel: "one"', 'Tools', 'CC-BY-SA-4.0'))
        self.assertEqual(entry['contributor'], 'maker')
        self.assertEqual(entry['submitted_by'], 'maker')
        self.assertEqual(entry['content_license'], PUBLICATION_FIELDS['Listing content license'])
        self.assertTrue(entry['publication_permission'])
        snapshot = json.loads((self.archive(entry) / 'submission.json').read_text(encoding='utf-8'))
        self.assertEqual(snapshot['issue'], submission)
        self.assertEqual(snapshot['comments'], self.comments)
        manifest = json.loads((self.archive(entry) / 'attachments.json').read_text(encoding='utf-8'))
        self.assertEqual([item['url'] for item in manifest], [UPLOAD, COMMENT_IMAGE])
        for item in manifest:
            data = (self.archive(entry) / item['file']).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), item['sha256'])
        page = (self.root / 'docs/panels/contrib-1/index.md').read_text(encoding='utf-8')
        metadata = yaml.safe_load(page.split('---')[1])
        self.assertEqual(metadata['title'], entry['title'])
        self.assertIn('First paragraph.\n\nSecond paragraph.', page)
        self.assertIn('Extra future field', page)
        self.assertIn('Comment by reviewer', page)
        self.assertIn(f'https://github.com/{importer.SOURCE_REPOSITORY}/tree/main/panels/contrib-1', page)
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        self.assertEqual(payload['custom'], 'keep')
        self.assertIn(self.original['panels'][0], payload['panels'])

    def test_photo_form_archives_zip_settings_and_unicode_without_extracting_or_executing(self):
        submission = issue()
        settings = {'horizontalPitch': 35, 'verticalUnits': 2.5, 'upper_lip': 2.5, 'part': 'makerpanel'}
        submission['body'] = form(**{
            'Device Name': 'Device \u03a9: "wide"', 'Purchase Url': 'https://example.com/device',
            'Customizer settings': f'```json\n{json.dumps(settings, indent=2)}\n```',
            'SVG and preview image': f'[design.zip]({ZIP})\n\n![Preview]({UPLOAD})',
            'Description and fit checks': '<script>alert("unsafe")</script>\n\nMeasured.',
            'Design license': 'MIT', **PUBLICATION_FIELDS,
        })
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual((entry['horizontalPitch'], entry['verticalUnits']), (35, 2.5))
        self.assertEqual(entry['buy_url'], 'https://example.com/device')
        manifest = json.loads((self.archive(entry) / 'attachments.json').read_text(encoding='utf-8'))
        archive = next(item for item in manifest if item['url'] == ZIP)
        self.assertEqual((self.archive(entry) / archive['file']).read_bytes(), b'ZIP source bytes')
        self.assertEqual(archive['original_name'], 'design.zip')
        snapshot = json.loads((self.archive(entry) / 'submission.json').read_text(encoding='utf-8'))
        self.assertEqual(snapshot['issue']['body'], submission['body'])
        page = (self.root / 'docs/panels/contrib-1/index.md').read_text(encoding='utf-8')
        self.assertNotIn('<script>', page)
        self.assertIn('&lt;script&gt;', page)
        self.assertIn('Device \u03a9', page)
        self.assertEqual(entry['thumbnail'], '')
        self.assertEqual(entry['thumbnail_source'], 'openscad')

    def test_purchase_links_from_current_and_legacy_forms_reach_gallery_and_detail_page(self):
        labels = ('Purchase Link for your panel (optional)', 'Buy Now URL (optional)',
                  'Purchase URL (optional)', 'Purchase Url')
        for number, label in enumerate(labels, 1):
            with self.subTest(label=label):
                url = f'https://example.com/panel-{number}'
                self.run_import(issue(number, **{label: url}))
                payload = json.loads(self.gallery.read_text(encoding='utf-8'))
                entry = next(entry for entry in payload['panels'] if entry['slug'] == f'contrib-{number}')
                self.assertEqual(entry['buy_url'], url)
                page = (self.root / f'docs/panels/contrib-{number}/index.md').read_text(encoding='utf-8')
                self.assertIn(f'href="{url}">Where to buy', page)

    def test_checked_out_submission_form_labels_map_to_gallery_metadata(self):
        relative = Path('.github/ISSUE_TEMPLATE/submit-panel.yml')
        candidates = [ROOT / '_contrib' / relative, ROOT.parent / 'makerpanel_contrib' / relative]
        template = next((path for path in candidates if path.is_file()), None)
        if template is None:
            self.skipTest('Contribution form not checked out; CI checks it out before these tests.')
        schema = yaml.safe_load(template.read_text(encoding='utf-8'))
        fields = {item['id']: item['attributes'] for item in schema['body'] if 'id' in item}
        values = {
            'name': 'Form contract panel', 'tagline': 'Shared panel',
            'category': fields['category']['options'][0],
            'horizontal_pitch': '12', 'vertical_units': '3', 'description': 'Fit checked.',
            'github_url': 'https://example.com/design', 'purchase_url': 'https://example.com/buy',
            'license': 'MIT', 'creator': 'Form creator', 'content_license': fields['content_license']['value'],
            'publication_permission': '- [X] ' + fields['publication_permission']['options'][0]['label'],
        }
        submission = issue()
        submission['body'] = form(**{fields[key]['label']: value for key, value in values.items()})
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual(entry['buy_url'], 'https://example.com/buy')
        self.assertEqual(entry['design_url'], 'https://example.com/design')
        self.assertEqual(entry['contributor'], 'Form creator')
        self.assertEqual(entry['category'], values['category'])
        self.assertEqual((entry['license'], entry['content_license']), ('MIT', values['content_license']))

    def test_unified_customizer_submission_uses_settings_and_preserves_distinct_licenses(self):
        creator = 'Designer <img src=x onerror=alert(1)>'
        submission = issue(**{
            'Creator / rights holder': creator,
            'License': '', 'Design license': 'CERN-OHL-S-2.0',
            'Listing content license': 'CC-BY-4.0; preview by Photographer.',
            'Horizontal Pitch (HP)': '', 'Vertical Units (U)': '',
            'Customizer settings': '```json\n{"horizontalPitch": 35, "verticalUnits": 2.5}\n```',
            'Thumbnail Image': '', 'Design attachments': f'![Preview]({UPLOAD})',
            'Cover image': f'![Finished panel]({COMMENT_IMAGE})',
        })
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual((entry['horizontalPitch'], entry['verticalUnits']), (35, 2.5))
        self.assertEqual(entry['contributor'], creator)
        self.assertEqual(entry['submitted_by'], 'maker')
        self.assertEqual(entry['license'], 'CERN-OHL-S-2.0')
        self.assertEqual(entry['content_license'], 'CC-BY-4.0; preview by Photographer.')
        self.assertTrue(entry['thumbnail'].endswith('.jpg'))
        self.assertEqual(entry['thumbnail_source'], 'uploaded')
        page = (self.root / 'docs/panels/contrib-1/index.md').read_text(encoding='utf-8')
        self.assertIn('Creator: Designer &lt;img', page)
        self.assertNotIn('<img src=x', page)
        self.assertIn('Design license: CERN-OHL-S-2.0', page)
        self.assertIn('Listing content license / permission: CC-BY-4.0; preview by Photographer.', page)

    def test_listing_only_does_not_infer_a_design_license_from_repository_mit(self):
        submission = issue(**{
            'License': '', 'Design license': 'Listing only - design files not supplied',
            'Listing content license': 'MakerPanel may publish and archive my description and photos.',
        })
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual(entry['license'], 'Listing only - design files not supplied')
        self.assertNotIn('scadFile', entry)
        self.assertIn('MakerPanel may publish', entry['content_license'])

    def test_unified_form_requires_dimensions_directly_or_in_customizer_settings(self):
        for fields in (
            {'Horizontal Pitch (HP)': ''},
            {'Vertical Units (U)': ''},
            {'Horizontal Pitch (HP)': '', 'Vertical Units (U)': '', 'Customizer settings': '{}'},
        ):
            with self.subTest(fields=fields), self.assertRaisesRegex(ValueError, 'both HP and U'):
                self.run_import(issue(**fields))
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_unconfirmed_or_missing_licensing_prevents_import(self):
        before = self.gallery.read_bytes()
        for fields, error in (
            ({'Publication permission': ''}, 'Publication permission'),
            ({'Publication permission': PUBLICATION_FIELDS['Publication permission'].replace('[X]', '[ ]')},
             'Publication permission'),
            ({'Publication permission': '- [X] MIT by default'}, 'Publication permission'),
            ({'Listing content license': ''}, 'Listing content license'),
            ({'License': ''}, 'design license'),
        ):
            with self.subTest(fields=fields), self.assertRaisesRegex(ValueError, error):
                self.run_import(issue(**fields))
            self.assertEqual(self.gallery.read_bytes(), before)
            self.assertFalse((self.root / 'docs/panels').exists())
        self.downloads.assert_not_called()

    def test_reruns_are_no_ops_and_edits_keep_old_revisions_and_manual_metadata(self):
        submission = issue()
        self.run_import(submission)
        first_entry = self.entry()
        before = {path.relative_to(self.root): path.read_bytes()
                  for path in self.root.rglob('*') if path.is_file()}
        downloads = self.downloads.call_count
        self.assertEqual(self.run_import(submission), 0)
        self.assertEqual(self.downloads.call_count, downloads)
        self.assertEqual(before, {path.relative_to(self.root): path.read_bytes()
                                  for path in self.root.rglob('*') if path.is_file()})
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        for entry in payload['panels']:
            if entry['slug'] == 'contrib-1':
                entry['manufacturingNote'] = 'Laser cut only.'
        self.gallery.write_text(json.dumps(payload), encoding='utf-8')
        edited = issue(**{'Panel Name': 'Renamed', 'Extra future field': 'Updated'})
        self.assertEqual(self.run_import(edited), 0)
        self.assertEqual(self.entry()['title'], first_entry['title'])
        self.approval['id'] += 1
        self.run_import(edited)
        current = self.entry()
        self.assertEqual(current['slug'], first_entry['slug'])
        self.assertEqual(current['title'], 'Renamed')
        self.assertEqual(current['manufacturingNote'], 'Laser cut only.')
        self.assertNotEqual(current['source_revision'], first_entry['source_revision'])
        for path, data in before.items():
            if 'submissions' in path.parts:
                self.assertEqual((self.root / path).read_bytes(), data)

    def test_same_names_from_different_issues_do_not_overwrite_each_other(self):
        self.run_import(issue(1), issue(2))
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        self.assertEqual({entry['slug'] for entry in payload['panels']},
                         {'existing', 'contrib-1', 'contrib-2'})

    def test_label_gate_blocks_pending_incomplete_rejected_nsfw_unapproved_and_pull_requests(self):
        before = self.gallery.read_bytes()
        for label in ('pending', 'incomplete', 'rejected', 'nsfw'):
            submission = issue()
            submission['labels'].append({'name': label.upper()})
            with self.subTest(label=label), self.assertRaisesRegex(ValueError, 'not an approved'):
                self.run_import(submission)
        for extra in ({'labels': []}, {'pull_request': {}}, {'state': 'closed'}):
            submission = {**issue(), **extra}
            with self.assertRaisesRegex(ValueError, 'not an approved'):
                self.run_import(submission)
        self.assertEqual(self.gallery.read_bytes(), before)
        self.downloads.assert_not_called()

    def test_failure_does_not_publish_a_partial_batch(self):
        before = self.gallery.read_bytes()
        with self.assertRaisesRegex(ValueError, 'Invalid U dimension'):
            self.run_import(issue(1), issue(2, **{'Vertical Units (U)': 'not a size'}))
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/panels').exists())
        self.assertFalse(list(self.root.glob('makerpanel-import-*')))
        with patch.object(importer, 'urlopen', side_effect=OSError('download failed')):
            with self.assertRaisesRegex(OSError, 'download failed'):
                self.run_import(issue())
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_existing_slug_or_untracked_directory_is_never_overwritten(self):
        payload = copy.deepcopy(self.original)
        payload['panels'].append({'slug': 'contrib-1', 'title': 'Unrelated'})
        self.gallery.write_text(json.dumps(payload), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'slug collision'):
            self.run_import(issue())
        self.gallery.write_text(json.dumps(self.original), encoding='utf-8')
        directory = self.root / 'docs/panels/contrib-1'
        directory.mkdir(parents=True)
        with self.assertRaisesRegex(ValueError, 'would be overwritten'):
            self.run_import(issue())

    def test_missing_or_corrupt_archives_fail_instead_of_reporting_unchanged(self):
        self.run_import(issue())
        entry = self.entry()
        manifest = json.loads((self.archive(entry) / 'attachments.json').read_text(encoding='utf-8'))
        asset = self.archive(entry) / manifest[0]['file']
        asset.write_bytes(b'corrupted')
        with self.assertRaisesRegex(ValueError, 'Corrupt archived attachment'):
            self.run_import(issue())
        asset.unlink()
        with self.assertRaisesRegex(ValueError, 'Incomplete previous import'):
            self.run_import(issue())

    def test_gallery_sync_keeps_imported_panels_and_their_source_metadata(self):
        self.run_import(issue())
        expected = self.entry()
        examples = self.root / 'examples'
        example = examples / 'sample'
        example.mkdir(parents=True)
        (example / 'README.md').write_text('# Sample\n', encoding='utf-8')
        with patch.object(hooks, 'EXAMPLES_DIR', examples), \
                patch.object(hooks, 'GALLERY_JSON_PATH', self.gallery), \
                patch.object(hooks, 'EXAMPLE_OVERRIDES', {}):
            hooks.sync_examples_into_gallery_json()
        self.assertEqual(self.entry(), expected)

    def test_api_pagination_includes_all_issues_and_comments(self):
        for path in ('issues', 'issues/1/comments'):
            with self.subTest(path=path), patch.object(
                    importer, 'api_json', side_effect=[list(range(100)), [100]]) as api:
                result = self.api_list(path, 'token', state='all')
                self.assertEqual(result, list(range(101)))
                self.assertIn('page=2', api.call_args.args[0])

    def test_removing_approval_accepts_github_empty_204_response(self):
        response = io.BytesIO(b'')
        response.status = 204
        with patch.object(importer, 'urlopen', return_value=response):
            self.assertIsNone(importer.api_json('issues/1/labels/approved', 'write-token', method='DELETE'))

    def test_selection_only_includes_open_approved_issues(self):
        approved = issue(1)
        rejected = issue(2)
        rejected['labels'].append({'name': 'rejected'})
        pull_request = {**issue(3), 'pull_request': {}}
        closed = {**issue(4), 'state': 'closed'}
        with patch.object(importer, 'api_list', return_value=[approved, rejected, pull_request, closed]) as api, \
                patch.object(importer, 'import_issues', return_value=1) as run, \
                patch.dict(os.environ, {'GITHUB_TOKEN': 'token'}), \
                patch('sys.argv', ['import_approved_panels.py']):
            importer.main()
        self.assertEqual(run.call_args.args[0], [approved])
        self.assertEqual(api.call_args.kwargs['state'], 'open')

    def test_post_approval_edits_or_comments_require_review_before_first_import(self):
        submission = issue()
        submission['updated_at'] = '2026-12-15T12:01:00Z'
        with self.assertRaisesRegex(ValueError, 'changed after approval'):
            self.run_import(submission)
        self.comments[0]['updated_at'] = '2026-12-15T12:01:00Z'
        with self.assertRaisesRegex(ValueError, 'comments changed after approval'):
            self.run_import(issue())
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_imported_pages_and_attachments_pass_a_strict_mkdocs_build(self):
        self.run_import(issue(**{
            'Tell us about your panel': 'First paragraph.\n\n<script>untrusted()</script>',
            'GitHub Repository or Design Files URL': 'https://example.com/design?x=1&y=2',
            'Additional Photos (optional)': f'[design.zip]({ZIP})',
        }))
        (self.root / 'docs/gallery.md').write_text('# Gallery\n', encoding='utf-8')
        config_path = self.root / 'mkdocs.yml'
        config_path.write_text(
            'site_name: Imported gallery\nstrict: true\nplugins: []\n'
            'nav:\n  - Gallery: gallery.md\nnot_in_nav: |\n  panels/**/index.md\n',
            encoding='utf-8')
        build(load_config(config_file=str(config_path)))
        page = (self.root / 'site/panels/contrib-1/index.html').read_text(encoding='utf-8')
        self.assertIn('href="https://example.com/design?x=1&amp;y=2"', page)
        self.assertNotIn('<script>untrusted()', page)
        for asset in (self.archive(self.entry()) / 'assets').iterdir():
            built_asset = self.root / 'site' / asset.relative_to(self.root / 'docs')
            self.assertEqual(built_asset.read_bytes(), asset.read_bytes())

    def prepare_backup(self):
        self.run_import(issue())
        contrib = self.root / 'contrib'
        contrib.mkdir()
        publisher.backup_imports([self.entry()], self.root, contrib)
        return contrib

    def cover_manifest(self):
        manifest = self.root / 'selected.json'
        manifest.write_text(importer.json_text([self.entry()]), encoding='utf-8')
        return manifest

    def test_explicit_cover_is_preserved_after_image_validation_without_selecting_openscad(self):
        self.run_import(issue())
        before = self.entry()['thumbnail']

        def validate_image(args, **kwargs):
            request = json.loads(Path(args[args.index('--catalog') + 1]).read_text(encoding='utf-8'))['panels'][0]
            self.assertEqual(request['thumbnail'], before)
            self.assertNotIn('scadFile', request)
            self.assertNotIn('--input-dir', args)
            self.assertNotIn('CONTRIB_TOKEN', kwargs['env'])
            output = Path(args[args.index('--output-dir') + 1])
            output.mkdir()
            png = output / 'cover.png'
            png.write_bytes(b'\x89PNG\r\n\x1a\nvalidated image')
            (output / 'manifest.json').write_text(json.dumps({'panels': {'contrib-1': {
                'light': os.path.relpath(png, self.root / 'docs').replace('\\', '/')}}}), encoding='utf-8')

        with patch.dict(os.environ, {'CONTRIB_TOKEN': 'write-token'}), \
                patch.object(covers.subprocess, 'run', side_effect=validate_image) as renderer:
            covers.generate_covers(self.cover_manifest(), self.root)
        renderer.assert_called_once()
        self.assertEqual(self.entry()['thumbnail'], before)
        self.assertEqual(self.entry()['thumbnail_source'], 'uploaded')

    def test_bad_metadata_marks_only_the_failed_issue_incomplete_with_a_safe_actionable_comment(self):
        submission = issue(**{'Horizontal Pitch (HP)': 'do-not-repeat-private-field'})
        submission['labels'].append({'name': 'maintainer-note'})
        before = self.gallery.read_bytes()
        with patch.object(importer, 'api_json', return_value=submission) as api:
            with self.assertRaises(importer.SubmissionError):
                importer.import_issues([submission], 'read-token', self.root, feedback_token='write-token')
        self.assertEqual([call.args[0] for call in api.call_args_list], [
            'issues/1', 'issues/1/labels', 'issues/1/comments', 'issues/1/labels/approved'])
        self.assertTrue(all(call.args[1] == 'write-token' for call in api.call_args_list))
        self.assertEqual(api.call_args_list[1].kwargs, {'method': 'POST', 'data': {'labels': ['incomplete']}})
        comment = api.call_args_list[2].kwargs['data']['body']
        self.assertIn('Invalid HP dimension', comment)
        self.assertIn('maintainer must remove `incomplete` and reapply `approved`', comment)
        self.assertIn('not a rejection', comment)
        self.assertNotIn('do-not-repeat-private-field', comment)
        self.assertEqual(api.call_args_list[3].kwargs, {'method': 'DELETE'})
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_json_and_link_errors_are_contributor_fixable_without_echoing_input(self):
        for fields, reason in [
            ({'Customizer settings': '{private malformed settings'}, 'valid JSON'),
            ({'Purchase Url': 'https://[private-invalid-host'}, 'valid HTTP(S)'),
        ]:
            with self.subTest(fields=fields):
                with self.assertRaises(importer.SubmissionError) as error:
                    importer.panel_metadata(importer.parse_fields(issue(**fields)['body']))
                self.assertIn(reason, error.exception.public_reason)
                self.assertNotIn('private', error.exception.public_reason)

    def test_identical_feedback_is_not_posted_again_after_reapproval(self):
        submission = issue()

        def respond(path, token, **kwargs):
            if kwargs.get('method') == 'POST' and path.endswith('/comments'):
                self.comments.append({'body': kwargs['data']['body']})
            return submission

        with patch.object(importer, 'api_json', side_effect=respond) as api:
            importer.mark_incomplete(submission, 'Please provide a cover.', 'write-token')
            importer.mark_incomplete(submission, 'Please provide a cover.', 'write-token')
        comments = [call for call in api.call_args_list if call.args[0] == 'issues/1/comments']
        self.assertEqual(len(comments), 1)

    def test_changed_or_unapproved_issues_are_not_relabelled_from_stale_validation(self):
        submission = issue(**{'License': ''})
        for change in ({'body': 'Corrected'}, {'updated_at': '2026-12-15T13:00:00Z'},
                       {'state': 'closed'}, {'labels': [{'name': 'rejected'}]}):
            with self.subTest(change=change):
                with patch.object(importer, 'api_json', return_value={**submission, **change}) as api:
                    with self.assertRaisesRegex(RuntimeError, 'maintainer review'):
                        importer.import_issues([submission], 'read-token', self.root, feedback_token='write-token')
                api.assert_called_once_with('issues/1', 'write-token')

    def test_feedback_api_failure_stops_the_job_without_removing_approval_or_publishing(self):
        submission = issue(**{'License': ''})

        def respond(path, token, **kwargs):
            if path.endswith('/comments'):
                raise OSError('GitHub refused the comment')
            return submission

        with patch.object(importer, 'api_json', side_effect=respond) as api:
            with self.assertRaisesRegex(OSError, 'refused the comment'):
                importer.import_issues([submission], 'read-token', self.root, feedback_token='write-token')
        self.assertFalse(any(call.kwargs.get('method') == 'DELETE' for call in api.call_args_list))
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_download_outages_do_not_mark_submissions_incomplete(self):
        with patch.object(importer, 'download_attachment', side_effect=OSError('Attachment service unavailable')), \
                patch.object(importer, 'api_json') as api:
            with self.assertRaisesRegex(OSError, 'unavailable'):
                importer.import_issues([issue()], 'read-token', self.root, feedback_token='write-token')
        api.assert_not_called()

    def test_corrupt_zip_is_marked_incomplete_before_any_backup_is_applied(self):
        submission = issue(**{'Design attachments': f'[Design ZIP]({ZIP})'})
        self.run_import(submission)
        contrib = self.root / 'contrib'
        contrib.mkdir()
        with patch.object(importer, 'api_json', return_value=submission) as api:
            with self.assertRaisesRegex(importer.SubmissionError, 'ZIP is corrupt'):
                publisher.backup_imports([self.entry()], self.root, contrib, feedback_token='write-token')
        comment = next(call.kwargs['data']['body'] for call in api.call_args_list
                       if call.args[0].endswith('/comments'))
        self.assertIn('Re-upload it as a standard ZIP', comment)
        self.assertEqual(list(contrib.iterdir()), [])

    def test_only_attributed_model_failures_trigger_feedback_not_renderer_infrastructure_failures(self):
        submission = issue(**{'Thumbnail Image': ''})
        self.run_import(submission)
        archive = self.archive(self.entry())
        source = archive / 'assets/model.scad'
        source.write_text('cube(10);', encoding='utf-8')
        attachments = json.loads((archive / 'attachments.json').read_text(encoding='utf-8'))
        attachments.append({'file': 'assets/model.scad', 'sha256': hashlib.sha256(source.read_bytes()).hexdigest()})
        (archive / 'attachments.json').write_text(importer.json_text(attachments), encoding='utf-8')
        for attributed in (False, True):
            with self.subTest(attributed=attributed):
                def fail_renderer(args, **kwargs):
                    output = Path(args[args.index('--output-dir') + 1])
                    output.mkdir()
                    (output / 'report.json').write_text(json.dumps([{
                        'slug': 'contrib-1', 'status': 'failed', 'submissionError': attributed,
                        'submissionReason': 'cad-dependencies',
                        'error': 'private-engine-output',
                    }]), encoding='utf-8')
                    raise subprocess.CalledProcessError(1, 'node')

                with patch.object(covers.subprocess, 'run', side_effect=fail_renderer), \
                        patch.object(importer, 'api_json', return_value=submission) as api:
                    expected = importer.SubmissionError if attributed else subprocess.CalledProcessError
                    with self.assertRaises(expected):
                        covers.generate_covers(self.cover_manifest(), self.root, feedback_token='write-token')
                if attributed:
                    comment = next(call.kwargs['data']['body'] for call in api.call_args_list
                                   if call.args[0].endswith('/comments'))
                    self.assertIn('alternatively upload a raster Cover image', comment)
                    self.assertIn('missing or unreadable dependencies', comment)
                    self.assertNotIn('private-engine-output', comment)
                else:
                    api.assert_not_called()
        self.assertFalse((self.root / 'docs/panels/contrib-1/covers').exists())

    def test_corrupt_uploaded_cover_receives_decode_feedback_without_replacing_the_original(self):
        submission = issue()
        self.run_import(submission)
        before = self.gallery.read_bytes()

        def fail_image(args, **kwargs):
            output = Path(args[args.index('--output-dir') + 1])
            output.mkdir()
            (output / 'report.json').write_text(json.dumps([{
                'slug': 'contrib-1', 'status': 'failed', 'submissionError': True,
                'submissionReason': 'image-decode', 'error': 'private decoder output',
            }]), encoding='utf-8')
            raise subprocess.CalledProcessError(1, 'node')

        with patch.object(covers.subprocess, 'run', side_effect=fail_image), \
                patch.object(importer, 'api_json', return_value=submission) as api:
            with self.assertRaisesRegex(importer.SubmissionError, 'could not be decoded'):
                covers.generate_covers(self.cover_manifest(), self.root, feedback_token='write-token')
        comment = next(call.kwargs['data']['body'] for call in api.call_args_list
                       if call.args[0].endswith('/comments'))
        self.assertIn('Re-upload a valid PNG, JPEG, WebP or GIF', comment)
        self.assertNotIn('private decoder output', comment)
        self.assertEqual(self.gallery.read_bytes(), before)

    def test_invalid_svg_cover_is_rejected_instead_of_being_used_as_the_main_image(self):
        with self.assertRaisesRegex(ValueError, 'Cover image must be'):
            self.run_import(issue(**{'Thumbnail Image': '', 'Cover image':
                                    '![Trace](https://github.com/user-attachments/files/42/trace.svg)'}))
        self.assertFalse((self.root / 'docs/panels').exists())

    def test_missing_model_never_falls_back_to_preview_or_comment_images(self):
        self.run_import(issue(**{'Thumbnail Image': '', 'Design attachments': f'![Trace preview]({UPLOAD})'}))
        self.assertEqual(self.entry()['thumbnail'], '')
        before = self.gallery.read_bytes()
        with patch.object(covers.subprocess, 'run') as renderer:
            with self.assertRaisesRegex(ValueError, 'No unambiguous OpenSCAD'):
                covers.generate_covers(self.cover_manifest(), self.root)
        renderer.assert_not_called()
        self.assertEqual(self.gallery.read_bytes(), before)

    def test_source_selection_handles_bundled_dependencies_and_rejects_ambiguous_models(self):
        source = self.root / 'model.zip'
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr('design/main.scad', 'include <lib.scad>\npart();')
            bundle.writestr('design/lib.scad', 'module part() { cube(10); }')
            bundle.writestr('traced-object.svg', '<svg/>')
        attachments = [{'file': 'model.zip'}]
        with self.assertRaisesRegex(ValueError, 'No unambiguous OpenSCAD'):
            covers.prepare_source({}, attachments, self.root, self.root / 'ambiguous')
        selected, parameters = covers.prepare_source(
            {'OpenSCAD entry file': 'design/main.scad'}, attachments, self.root, self.root / 'selected')
        self.assertEqual(selected.name, 'main.scad')
        self.assertTrue((selected.parent / 'lib.scad').is_file())
        self.assertEqual(parameters, {})
        with self.assertRaisesRegex(ValueError, 'relative path'):
            covers.prepare_source({'OpenSCAD entry file': '../escape.scad'}, attachments,
                                  self.root, self.root / 'unsafe')

    def test_generated_cover_updates_gallery_detail_and_retry_manifest_without_changing_originals(self):
        self.run_import(issue(**{'Thumbnail Image': '', 'Customizer settings':
                                '```json\n{"horizontalPitch": 12, "verticalUnits": 3}\n```'}))
        entry = self.entry()
        archive = self.archive(entry)
        source = archive / 'assets/design.zip'
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr('photo-fit.scad', 'include <library.scad>\npart();')
            bundle.writestr('library.scad', 'module part() { cube(10); }')
            bundle.writestr('traced-object.svg', '<svg/>')
        attachments = json.loads((archive / 'attachments.json').read_text(encoding='utf-8'))
        attachments.append({'file': 'assets/design.zip', 'original_name': 'design.zip',
                            'url': ZIP, 'sha256': hashlib.sha256(source.read_bytes()).hexdigest()})
        (archive / 'attachments.json').write_text(importer.json_text(attachments), encoding='utf-8')
        original = (archive / 'submission.json').read_bytes()
        manifest = self.cover_manifest()

        def fake_renderer(args, **kwargs):
            catalog = Path(args[args.index('--catalog') + 1])
            request = json.loads(catalog.read_text(encoding='utf-8'))['panels'][0]
            self.assertEqual(request['thumbnail'], '')
            self.assertEqual(request['thumbnailParameters'], {'part': 'assembly', 'show_object': False})
            self.assertTrue(request['scadFile'].endswith('photo-fit.scad'))
            output = Path(args[args.index('--output-dir') + 1])
            output.mkdir()
            png = output / 'cover.png'
            png.write_bytes(b'\x89PNG\r\n\x1a\nrendered fixture')
            relative = os.path.relpath(png, self.root / 'docs').replace('\\', '/')
            (output / 'manifest.json').write_text(json.dumps({
                'panels': {'contrib-1': {'light': relative}}}), encoding='utf-8')

        with patch.object(covers.subprocess, 'run', side_effect=fake_renderer) as renderer:
            covers.generate_covers(manifest, self.root)
            self.assertEqual(renderer.call_count, 1)
            covers.generate_covers(manifest, self.root)
            self.assertEqual(renderer.call_count, 1, 'Retries must keep the already rendered cover.')
        entry = self.entry()
        self.assertEqual(entry['thumbnail'], f'panels/contrib-1/covers/{entry["source_revision"]}.png')
        self.assertTrue((self.root / 'docs' / entry['thumbnail']).is_file())
        self.assertIn('![Panel preview](covers/', (self.root / 'docs/panels/contrib-1/index.md')
                      .read_text(encoding='utf-8'))
        self.assertEqual(json.loads(manifest.read_text(encoding='utf-8'))[0]['thumbnail'], entry['thumbnail'])
        self.assertEqual((archive / 'submission.json').read_bytes(), original)
        self.assertNotIn('scadFile', entry, 'Cover rendering must not change the panel navigation to a customizer.')
        (self.root / 'docs' / entry['thumbnail']).write_bytes(b'damaged image')
        with self.assertRaisesRegex(ValueError, 'cover checksum mismatch'):
            covers.generate_covers(manifest, self.root)

    def test_renderer_failure_does_not_update_catalog_or_create_a_broken_cover(self):
        self.run_import(issue(**{'Thumbnail Image': ''}), issue(2, **{'Thumbnail Image': ''}))
        entries = json.loads(self.gallery.read_text(encoding='utf-8'))['panels'][1:]
        for entry in entries:
            archive = self.archive(entry)
            source = archive / 'assets/model.scad'
            source.write_text('cube(10);', encoding='utf-8')
            attachments = json.loads((archive / 'attachments.json').read_text(encoding='utf-8'))
            attachments.append({'file': 'assets/model.scad',
                                'sha256': hashlib.sha256(source.read_bytes()).hexdigest()})
            (archive / 'attachments.json').write_text(importer.json_text(attachments), encoding='utf-8')
        manifest = self.root / 'selected.json'
        manifest.write_text(importer.json_text(entries), encoding='utf-8')
        before = self.gallery.read_bytes()
        calls = 0

        def partial_render(args, **kwargs):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise subprocess.CalledProcessError(1, 'node')
            output = Path(args[args.index('--output-dir') + 1])
            output.mkdir()
            png = output / 'cover.png'
            png.write_bytes(b'\x89PNG\r\n\x1a\nrendered fixture')
            (output / 'manifest.json').write_text(json.dumps({'panels': {'contrib-1': {
                'light': os.path.relpath(png, self.root / 'docs').replace('\\', '/')}}}), encoding='utf-8')

        with patch.object(covers.subprocess, 'run', side_effect=partial_render):
            with self.assertRaises(subprocess.CalledProcessError):
                covers.generate_covers(manifest, self.root)
        self.assertEqual(calls, 2)
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/panels/contrib-1/covers').exists())
        self.assertFalse((self.root / 'docs/panels/contrib-2/covers').exists())
        self.assertEqual(json.loads(manifest.read_text(encoding='utf-8')), entries)

    def test_backup_keeps_originals_and_explodes_zip_for_editable_prs(self):
        self.run_import(issue())
        entry = self.entry()
        archive = self.archive(entry)
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as bundle:
            bundle.writestr('design/model.scad', 'cube(1);')
            bundle.writestr('LICENSE.txt', 'Designer license')
        source = archive / 'assets/design.zip'
        source.write_bytes(buffer.getvalue())
        manifest_path = archive / 'attachments.json'
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        manifest.append({'file': 'assets/design.zip', 'original_name': 'design.zip',
                         'url': ZIP, 'sha256': hashlib.sha256(source.read_bytes()).hexdigest()})
        manifest_path.write_text(importer.json_text(manifest), encoding='utf-8')
        contrib = self.root / 'contrib'
        contrib.mkdir()
        publisher.backup_imports([entry], self.root, contrib)
        backup = contrib / 'panels/contrib-1/submissions' / entry['source_revision']
        self.assertEqual((backup / 'assets/design.zip').read_bytes(), buffer.getvalue())
        editable = backup / 'editable/design/design/model.scad'
        self.assertEqual(editable.read_text(), 'cube(1);')
        editable.write_text('cube(2);')
        publisher.backup_imports([entry], self.root, contrib)
        self.assertEqual(editable.read_text(), 'cube(2);')
        self.assertTrue((contrib / 'panels/contrib-1/README.md').is_file())

    def test_zip_extraction_rejects_traversal_symlinks_duplicates_and_size_limits(self):
        bad_members = ('../escape', '/absolute', 'C:/drive', 'a\\escape', '.git/config', 'CON.txt')
        for name in bad_members:
            with self.subTest(name=name):
                source = self.root / 'bad.zip'
                with zipfile.ZipFile(source, 'w') as bundle:
                    member = zipfile.ZipInfo('placeholder')
                    member.filename = name
                    bundle.writestr(member, 'bad')
                with self.assertRaisesRegex(ValueError, 'Unsafe ZIP'):
                    publisher.explode_zip(source, self.root / 'extracted')
        source = self.root / 'bad.zip'
        member = zipfile.ZipInfo('link')
        member.external_attr = 0o120777 << 16
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr(member, '../escape')
        with self.assertRaisesRegex(ValueError, 'Unsafe ZIP'):
            publisher.explode_zip(source, self.root / 'extracted')
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr('a.txt', '123')
            bundle.writestr('A.txt', '456')
        with self.assertRaisesRegex(ValueError, 'Duplicate ZIP'):
            publisher.explode_zip(source, self.root / 'duplicates')
        with patch.object(publisher, 'MAX_FILE_BYTES', 2):
            with self.assertRaisesRegex(ValueError, 'oversized ZIP'):
                publisher.explode_zip(source, self.root / 'oversized')

    def test_closure_requires_backup_and_unchanged_approved_issue(self):
        contrib = self.prepare_backup()
        entry = self.entry()
        with patch.object(publisher, 'api_json', return_value=issue()) as api, \
                patch.object(publisher, 'api_list', return_value=self.comments):
            publisher.close_imports([entry], self.root, contrib, 'write-token')
            self.assertEqual(api.call_args.kwargs, {
                'method': 'PATCH', 'data': {'state': 'closed', 'state_reason': 'completed'}})
        for change in ({'body': 'Changed'}, {'labels': [{'name': 'rejected'}]}):
            with patch.object(publisher, 'api_json', return_value={**issue(), **change}) as api:
                with self.assertRaises(ValueError):
                    publisher.close_imports([entry], self.root, contrib, 'write-token')
                self.assertEqual(api.call_count, 1)
        with patch.object(publisher, 'api_json', return_value=issue()) as api, \
                patch.object(publisher, 'api_list', return_value=[]):
            with self.assertRaisesRegex(ValueError, 'comments changed'):
                publisher.close_imports([entry], self.root, contrib, 'write-token')
            self.assertEqual(api.call_count, 1)

    def test_missing_backup_or_api_failure_never_reports_success(self):
        contrib = self.prepare_backup()
        entry = self.entry()
        def fail_on_close(path, token, **kwargs):
            if kwargs.get('method') == 'PATCH':
                raise OSError('GitHub refused issue closure')
            return issue()
        with patch.object(publisher, 'api_json', side_effect=fail_on_close), \
                patch.object(publisher, 'api_list', return_value=self.comments):
            with self.assertRaisesRegex(OSError, 'refused issue closure'):
                publisher.close_imports([entry], self.root, contrib, 'token')
        marker = contrib / 'panels/contrib-1/submissions' / entry['source_revision'] / 'backup.json'
        marker.unlink()
        with patch.object(publisher, 'api_json') as api:
            with self.assertRaises(FileNotFoundError):
                publisher.close_imports([entry], self.root, contrib, 'token')
            api.assert_not_called()

    def test_backup_failure_leaves_contribution_repository_unchanged(self):
        self.run_import(issue())
        contrib = self.root / 'contrib'
        contrib.mkdir()
        readme = contrib / 'README.md'
        readme.write_text('Existing contribution repository.')
        with patch.object(publisher.shutil, 'copytree', side_effect=OSError('backup copy failed')):
            with self.assertRaisesRegex(OSError, 'backup copy failed'):
                publisher.backup_imports([self.entry()], self.root, contrib)
        self.assertEqual(list(contrib.iterdir()), [readme])

    def test_closure_is_idempotent_for_already_closed_items(self):
        contrib = self.prepare_backup()
        with patch.object(publisher, 'api_json', return_value={**issue(), 'state': 'closed'}) as api:
            publisher.close_imports([self.entry()], self.root, contrib, 'token')
            self.assertEqual(api.call_count, 1)

    def test_selection_manifest_includes_unchanged_imports_for_retry(self):
        self.run_import(issue())
        manifest = self.root / 'selected.json'
        saved = self.entry()
        with patch.object(importer, 'api_json', return_value=issue()), \
                patch.object(importer, 'import_issues', return_value=0), \
                patch.dict(os.environ, {'GITHUB_TOKEN': 'token'}), \
                patch('sys.argv', ['import_approved_panels.py', '--issue', '1', '--manifest', str(manifest)]), \
                patch.object(importer.Path, 'read_text', return_value=json.dumps({'panels': [saved]})):
            importer.main()
        self.assertEqual(json.loads(manifest.read_text(encoding='utf-8')), [saved])


class SecretScanTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.website = self.root / 'website'
        self.contrib = self.root / 'contrib'
        (self.website / 'docs/panels').mkdir(parents=True)
        (self.contrib / 'panels').mkdir(parents=True)
        (self.website / 'docs/gallery.json').write_text('{"panels": []}', encoding='utf-8')
        (self.website / 'docs/panels/README.txt').write_text('Clean submission.', encoding='utf-8')
        (self.contrib / 'panels/README.txt').write_text('Clean backup.', encoding='utf-8')

    def test_logged_read_errors_block_publication_even_if_scanner_exits_zero(self):
        result = subprocess.CompletedProcess([], 0, stdout=b'', stderr=b'archive read failed')
        with patch.object(scanner.subprocess, 'run', return_value=result):
            with self.assertRaisesRegex(RuntimeError, 'incomplete scan'):
                scanner.scan_imports(self.website, self.contrib)

    def test_detection_blocks_publication_without_echoing_scanner_output(self):
        result = subprocess.CompletedProcess([], 1, stdout=b'sensitive scanner output', stderr=b'')
        with patch.object(scanner.subprocess, 'run', return_value=result):
            with self.assertRaises(RuntimeError) as error:
                scanner.scan_imports(self.website, self.contrib)
        self.assertNotIn('sensitive scanner output', str(error.exception))

    def test_missing_target_does_not_pass_a_partial_scan(self):
        (self.website / 'docs/gallery.json').unlink()
        with patch.object(scanner.subprocess, 'run') as run:
            with self.assertRaises(FileNotFoundError):
                scanner.scan_imports(self.website, self.contrib)
            run.assert_not_called()

    @unittest.skipUnless(os.environ.get('GITLEAKS_BIN') or shutil.which('gitleaks'),
                         'Install Gitleaks to run secret-scanner integration checks.')
    def test_real_scanner_accepts_clean_files_and_blocks_raw_and_zipped_credentials(self):
        executable = os.environ.get('GITLEAKS_BIN') or shutil.which('gitleaks')
        scanner.scan_imports(self.website, self.contrib, executable)
        # Synthetic, never-issued credentials are generated only in the temporary fixture.
        credential = 'ghp_' + ''.join(secrets.choice(string.ascii_letters + string.digits) for _ in range(36))
        submission = self.website / 'docs/panels/submission.json'
        submission.write_text(json.dumps({'body': credential}), encoding='utf-8')
        with self.assertRaisesRegex(RuntimeError, 'blocked publication') as error:
            scanner.scan_imports(self.website, self.contrib, executable)
        self.assertNotIn(credential, str(error.exception))
        submission.unlink()
        bundle = self.contrib / 'panels/design.zip'
        with zipfile.ZipFile(bundle, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('settings.txt', credential)
        with self.assertRaisesRegex(RuntimeError, 'blocked publication'):
            scanner.scan_imports(self.website, self.contrib, executable)


if __name__ == '__main__':
    unittest.main()
