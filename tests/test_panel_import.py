# Copyright (c) 2026 Ranch Hand Robotics, LLC.
# SPDX-License-Identifier: MIT

"""Exercise approved contribution imports using isolated galleries and fake GitHub responses."""

import copy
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
import zipfile
from unittest.mock import patch
from email.message import Message
from urllib.parse import urlsplit

import yaml


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('panel_import', ROOT / 'scripts/import-panels.py')
importer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(importer)
RENDER_COVER = importer.render_cover
HOOK_SPEC = importlib.util.spec_from_file_location('import_gallery_hooks', ROOT / '.github/hooks.py')
hooks = importlib.util.module_from_spec(HOOK_SPEC)
HOOK_SPEC.loader.exec_module(hooks)

UPLOAD = 'https://github.com/user-attachments/assets/1234'
ZIP = 'https://github.com/user-attachments/assets/42'
COMMENT_IMAGE = 'https://user-images.githubusercontent.com/12/other.jpg'
PERMISSION_HEADING = 'Publication permission'
PERMISSION_STATEMENT = 'I give MakerPanel permission to publish and archive this submission.'
PUBLICATION_FIELDS = {
    'Listing content license': 'CC-BY-4.0; photos by maker.',
    PERMISSION_HEADING: f'- [X] {PERMISSION_STATEMENT}',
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
        self.contrib = self.root / 'import-contrib'
        (self.contrib / '.git').mkdir(parents=True)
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
        patcher = patch.object(importer, 'api_list', side_effect=lambda path:
                               copy.deepcopy([self.approval] if path.endswith('/events') else self.comments))
        patcher.start()
        self.addCleanup(patcher.stop)

        def fake_open(request, timeout):
            self.assertNotIn('Authorization', request.headers)
            name = urlsplit(request.full_url).path.rsplit('/', 1)[-1]
            response = io.BytesIO(self.zip_bytes if request.full_url == ZIP else b'image bytes')
            response.headers = Message()
            response.headers['Content-Type'] = 'image/png'
            if request.full_url == ZIP:
                response.headers['Content-Type'] = 'application/octet-stream'
                response.headers['Content-Disposition'] = 'attachment; filename="design.zip"'
            elif name.endswith('.svg'):
                response.headers['Content-Disposition'] = f'attachment; filename="{name}"'
            return response

        patcher = patch.object(importer, 'urlopen', side_effect=fake_open)
        self.downloads = patcher.start()
        self.addCleanup(patcher.stop)
        bundle = io.BytesIO()
        with zipfile.ZipFile(bundle, 'w') as archive:
            archive.writestr('photo-fit.scad', 'include <photo-fit-clamshell.scad>\n'
                             'include <photo-fit-tiles.scad>\n'
                             'outline_file = "traced-object.svg";\ncube(10);\n')
            archive.writestr('photo-fit-clamshell.scad', 'bundled copy must not be used')
            archive.writestr('makerpanel/common.scad', 'bundled copy must not be used')
            archive.writestr('traced-object.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>')
        self.zip_bytes = bundle.getvalue()
        for name in ('clamshell.scad', 'tiles.scad'):
            library = self.root / 'features/photo-fit' / name
            library.parent.mkdir(parents=True, exist_ok=True)
            library.write_text('// canonical library', encoding='utf-8')
        patcher = patch.object(importer, 'render_cover', side_effect=self.fake_cover)
        self.renderer = patcher.start()
        self.addCleanup(patcher.stop)

    @staticmethod
    def fake_cover(panel, root, workspace, **kwargs):
        workspace.mkdir(parents=True)
        covers = {}
        for theme in ('light', 'dark') if kwargs.get('input_dir') else ('light',):
            output = workspace / f'{theme}.png'
            output.write_bytes(b'\x89PNG\r\n\x1a\n' + theme.encode('ascii'))
            covers[theme] = output
        return covers

    def run_import(self, *issues):
        return importer.import_issues(issues, self.root)

    def entry(self):
        return next(entry for entry in json.loads(self.gallery.read_text(encoding='utf-8'))['panels']
                    if entry.get('source_repository') == importer.SOURCE_REPOSITORY and entry.get('issue_number') == 1)

    def panel_folder(self, entry):
        return (self.root / 'docs' / entry['thumbnail']).parent

    def test_standard_form_preserves_gallery_metadata_and_only_the_cover(self):
        submission = issue()
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual((entry['horizontalPitch'], entry['verticalUnits']), (12, 1.5))
        self.assertEqual((entry['title'], entry['category'], entry['license']),
                         ('Panel: "one"', 'Tools', 'CC-BY-SA-4.0'))
        self.assertEqual(entry['contributor'], 'maker')
        self.assertEqual(entry['submitted_by'], 'maker')
        self.assertEqual(entry['content_license'], PUBLICATION_FIELDS['Listing content license'])
        self.assertTrue(entry['publication_permission'])
        self.assertEqual(entry['panel_url'], submission['html_url'])
        self.assertEqual({path.name for path in self.panel_folder(entry).iterdir()}, {'cover.png'})
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        self.assertEqual(payload['custom'], 'keep')
        self.assertIn(self.original['panels'][0], payload['panels'])

    def test_photo_zip_publishes_only_model_outline_and_cover(self):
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
        self.assertEqual(entry['slug'], 'device-\u03c9-wide')
        self.assertEqual(entry['scadFile'], 'docs/contrib/device-\u03c9-wide/panel.scad')
        self.assertEqual(entry['scadAssets'], ['docs/contrib/device-\u03c9-wide/outline.svg'])
        self.assertEqual({file.name for file in self.panel_folder(entry).iterdir()},
                         {'cover.png', 'cover-dark.png', 'panel.scad', 'outline.svg'})
        self.assertEqual(entry['thumbnailDark'], 'contrib/device-\u03c9-wide/cover-dark.png')
        self.assertTrue((self.root / 'docs' / entry['thumbnailDark']).read_bytes().endswith(b'dark'))
        scad = (self.root / entry['scadFile']).read_text(encoding='utf-8')
        self.assertIn('include <features/photo-fit/clamshell.scad>', scad)
        self.assertIn('include <features/photo-fit/tiles.scad>', scad)
        self.assertIn('outline_file = "outline.svg";', scad)
        self.assertEqual(entry['thumbnailParameters'], {'part': 'assembly', 'show_object': False})
        self.assertEqual(self.renderer.call_args.args[0]['thumbnailParameters'], entry['thumbnailParameters'])
        self.assertIn('.cache/thumbnails/panel-import-', self.renderer.call_args.args[0]['scadFile'])
        self.assertFalse(list((self.root / '.cache/thumbnails').iterdir()))
        self.assertFalse((self.contrib / 'panels').exists())
        self.assertEqual(entry['thumbnail_source'], 'openscad')
        self.approval['id'] += 1
        self.run_import(issue())
        self.assertNotIn('thumbnailDark', self.entry())
        self.assertFalse((self.root / 'docs' / entry['thumbnailDark']).exists())

    def test_uploaded_cover_avoids_rendering_and_reapproval_removes_obsolete_model_assets(self):
        self.run_import(issue(**{'Design attachments': ZIP}))
        self.renderer.assert_called_once()
        self.assertNotIn('scadFile', self.renderer.call_args.args[0])
        first = self.entry()
        self.assertIn('scadFile', first)
        self.approval['id'] += 1
        self.run_import(issue())
        current = self.entry()
        self.assertNotIn('scadFile', current)
        self.assertNotIn('scadAssets', current)
        self.assertEqual(self.panel_folder(current), self.panel_folder(first))
        self.assertEqual({path.name for path in self.panel_folder(current).iterdir()}, {'cover.png'})

    def test_purchase_links_from_current_and_legacy_forms_reach_gallery(self):
        labels = ('Purchase Link for your panel (optional)', 'Buy Now URL (optional)',
                  'Purchase URL (optional)', 'Purchase Url')
        for number, label in enumerate(labels, 1):
            with self.subTest(label=label):
                url = f'https://example.com/panel-{number}'
                self.run_import(issue(number, **{label: url}))
                payload = json.loads(self.gallery.read_text(encoding='utf-8'))
                entry = next(entry for entry in payload['panels'] if entry.get('issue_number') == number)
                self.assertEqual(entry['buy_url'], url)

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
            'other_items_needed': '```yaml\n- name: Component\n  url: https://example.com/part?tag=author\n```',
            'license': 'MIT', 'creator': 'Form creator',
            'publication_permission': '- [X] ' + fields['publication_permission']['options'][0]['label'],
            'thumbnail': f'![Cover]({UPLOAD})',
        }
        submission = issue()
        submission['body'] = form(**{fields[key]['label']: value for key, value in values.items()})
        self.run_import(submission)
        entry = self.entry()
        self.assertEqual(entry['buy_url'], 'https://example.com/buy')
        self.assertEqual(entry['design_url'], 'https://example.com/design')
        self.assertEqual(entry['otherItemsNeeded'], [
            {'name': 'Component', 'url': 'https://example.com/part?tag=author'},
        ])
        self.assertEqual(entry['contributor'], 'Form creator')
        self.assertEqual(entry['category'], values['category'])
        self.assertEqual(entry['license'], 'MIT')
        self.assertEqual(entry['content_license'],
                         'MakerPanel may publish and archive the listing description, photos, and previews.')

    def test_other_items_import_normalizes_fields_and_reapproval_clears_the_list(self):
        text = ('- name: " Component "\n  url: https://example.com/part?tag=author&ref=panel\n'
                '  quantity: 2\n  notes: " Check fit. "\n  when: {enabled: true}\n')
        expected = [{'name': 'Component', 'url': 'https://example.com/part?tag=author&ref=panel',
                     'quantity': 2, 'notes': 'Check fit.', 'when': {'enabled': True}}]
        for value in (text, f'```yaml\n{text}```'):
            with self.subTest(value=value):
                self.approval['id'] += 1
                self.run_import(issue(**{'Other items needed': value}))
                self.assertEqual(self.entry()['otherItemsNeeded'], expected)
        self.approval['id'] += 1
        self.run_import(issue(**{'Other items needed': '_No response_'}))
        self.assertEqual(self.entry()['otherItemsNeeded'], [])

    def test_invalid_other_items_fail_before_publishing(self):
        for value in ('- [', 'null', 'name: Component', '- name: Component',
                      '- {name: Component, url: "javascript:alert(1)"}',
                      '- {name: Component, url: "https://user:pass@example.com"}',
                      '- {name: Component, url: "https://example.com", quantity: 0}',
                      '- {name: Component, url: "https://example.com", notes: []}',
                      '- {name: Component, url: "https://example.com", when: []}'):
            with self.subTest(value=value):
                with self.assertRaisesRegex(importer.SubmissionError, 'Other items needed'):
                    self.run_import(issue(**{'Other items needed': value}))
                self.assertEqual(json.loads(self.gallery.read_text(encoding='utf-8')), self.original)
        self.downloads.assert_not_called()

    def test_reviewed_permission_does_not_need_current_template_wording(self):
        self.run_import(issue(**{'Publication permission': '- [x] MakerPanel may publish my listing.'}))
        self.assertTrue(self.entry()['publication_permission'])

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
        self.assertTrue(entry['thumbnail'].endswith('/cover.png'))
        self.assertEqual(entry['thumbnail_source'], 'uploaded')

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
        self.assertFalse((self.root / 'docs/contrib').exists())

    def test_unconfirmed_or_missing_licensing_prevents_import(self):
        before = self.gallery.read_bytes()
        for fields, error in (
            ({'Publication permission': ''}, 'Publication permission'),
            ({'Publication permission': PUBLICATION_FIELDS['Publication permission'].replace('[X]', '[ ]')},
             'Publication permission'),
            ({'Publication permission': 'I agree.', 'Other': '- [X] Yes'}, 'Publication permission'),
            ({'License': ''}, 'design license'),
        ):
            with self.subTest(fields=fields), self.assertRaisesRegex(ValueError, error):
                self.run_import(issue(**fields))
            self.assertEqual(self.gallery.read_bytes(), before)
            self.assertFalse((self.root / 'docs/contrib').exists())
        self.downloads.assert_not_called()

    def test_reruns_are_no_ops_and_reapproval_keeps_folder_and_manual_metadata(self):
        submission = issue()
        self.run_import(submission)
        first_entry = self.entry()
        before = {path.relative_to(self.root): path.read_bytes()
                  for path in self.root.rglob('*') if path.is_file()}
        downloads = self.downloads.call_count
        self.run_import({**submission, 'node_id': 'unrelated metadata'})
        self.assertEqual(self.downloads.call_count, downloads)
        self.assertEqual(before, {path.relative_to(self.root): path.read_bytes()
                                  for path in self.root.rglob('*') if path.is_file()})
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        for entry in payload['panels']:
            if entry['slug'] == first_entry['slug']:
                entry['manufacturingNote'] = 'Laser cut only.'
        self.gallery.write_text(json.dumps(payload), encoding='utf-8')
        edited = issue(**{'Panel Name': 'Renamed', 'Extra future field': 'Updated'})
        with self.assertRaisesRegex(ValueError, 'changed after import'):
            self.run_import(edited)
        self.assertEqual(self.entry()['title'], first_entry['title'])
        self.approval['id'] += 1
        self.run_import(edited)
        current = self.entry()
        self.assertEqual(current['slug'], first_entry['slug'])
        self.assertEqual(current['title'], 'Renamed')
        self.assertEqual(current['manufacturingNote'], 'Laser cut only.')
        self.assertNotEqual(current['source_revision'], first_entry['source_revision'])
        self.assertEqual(list((self.root / 'docs/contrib').iterdir()), [self.panel_folder(current)])

    def test_same_names_from_different_issues_do_not_overwrite_each_other(self):
        existing = self.root / 'docs/contrib/PANEL-ONE-2'
        existing.mkdir(parents=True)
        self.run_import(issue(1), issue(2), issue(3, **{'Panel Name': 'CON'}))
        payload = json.loads(self.gallery.read_text(encoding='utf-8'))
        self.assertEqual({entry.get('issue_number'): entry['slug'] for entry in payload['panels']}, {
            None: 'existing', 1: 'panel-one', 2: 'panel-one-3', 3: 'con-panel',
        })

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
        self.assertFalse((self.root / 'docs/contrib').exists())
        self.assertFalse(list(self.root.glob('makerpanel-import-*')))
        with patch.object(importer, 'urlopen', side_effect=OSError('download failed')):
            with self.assertRaisesRegex(OSError, 'download failed'):
                self.run_import(issue())
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/contrib').exists())

    def test_existing_catalog_slug_is_never_overwritten(self):
        payload = copy.deepcopy(self.original)
        existing = {'slug': 'panel-one', 'title': 'Unrelated'}
        payload['panels'].append(existing)
        self.gallery.write_text(json.dumps(payload), encoding='utf-8')
        self.run_import(issue())
        self.assertIn(existing, json.loads(self.gallery.read_text(encoding='utf-8'))['panels'])
        self.assertEqual(self.entry()['slug'], 'panel-one-2')

    def test_missing_cover_fails_instead_of_reporting_unchanged(self):
        self.run_import(issue())
        entry = self.entry()
        (self.panel_folder(entry) / 'cover.png').unlink()
        with self.assertRaisesRegex(ValueError, 'Missing imported file'):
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
                result = self.api_list(path, state='all')
                self.assertEqual(result, list(range(101)))
                self.assertIn('page=2', api.call_args.args[0])

    def test_selection_only_includes_open_approved_issues(self):
        approved = issue(1)
        rejected = issue(2)
        rejected['labels'].append({'name': 'rejected'})
        pull_request = {**issue(3), 'pull_request': {}}
        closed = {**issue(4), 'state': 'closed'}
        with patch.object(importer, 'api_list', return_value=[approved, rejected, pull_request, closed]) as api:
            self.assertEqual(importer.select_issues(None), [approved])
        self.assertEqual(api.call_args.kwargs['state'], 'open')

    def test_post_approval_edits_or_comments_require_review_before_first_import(self):
        submission = issue()
        submission['updated_at'] = '2026-12-15T12:01:00Z'
        with patch.object(importer, 'issue_edited_at', return_value=submission['updated_at']):
            with self.assertRaisesRegex(ValueError, 'changed after approval'):
                self.run_import(submission)
        rename = {'id': self.approval['id'] + 1, 'event': 'renamed'}
        with patch.object(importer, 'api_list', side_effect=[[self.approval, rename], self.comments]):
            with self.assertRaisesRegex(ValueError, 'changed after approval'):
                self.run_import(issue())
        self.comments[0]['updated_at'] = '2026-12-15T12:01:00Z'
        with self.assertRaisesRegex(ValueError, 'comments changed after approval'):
            self.run_import(issue())
        self.assertFalse((self.root / 'docs/contrib').exists())

    def test_metadata_updates_do_not_block_import_retry_or_closure(self):
        submission = {**issue(), 'updated_at': '2026-12-15T12:01:00Z'}
        with patch.object(importer, 'issue_edited_at', return_value=None) as edited_at:
            self.run_import(submission)
        edited_at.assert_called_once_with(1)
        entry = self.entry()
        current = {**submission, 'updated_at': '2026-12-15T12:02:00Z'}
        self.run_import(current)
        self.assertEqual(self.entry(), entry)
        with patch.object(importer, 'api_json', return_value=current) as api:
            importer.close_imports([entry], self.root)
        self.assertEqual(api.call_args.kwargs['method'], 'PATCH')

    def test_json_and_link_errors_are_contributor_fixable_without_echoing_input(self):
        for fields, reason in [
            ({'Customizer settings': '{private malformed settings'}, 'valid JSON'),
            ({'Purchase Url': 'https://[private-invalid-host'}, 'valid HTTP(S)'),
        ]:
            with self.subTest(fields=fields):
                with self.assertRaises(importer.SubmissionError) as error:
                    importer.panel_metadata(importer.parse_fields(issue(**fields)['body']))
                self.assertIn(reason, str(error.exception))
                self.assertNotIn('private', str(error.exception))

    def test_reports_model_errors_separately_from_renderer_infrastructure_failures(self):
        submission = issue(**{'Thumbnail Image': '', 'Design attachments': ZIP})
        for attributed in (False, True):
            with self.subTest(attributed=attributed):
                def fail_renderer(args, **kwargs):
                    output = Path(args[args.index('--output-dir') + 1])
                    output.mkdir()
                    (output / 'report.json').write_text(json.dumps([{
                        'slug': 'panel-one', 'status': 'failed', 'submissionError': attributed,
                        'submissionReason': 'cad-dependencies',
                        'error': 'private-engine-output',
                    }]), encoding='utf-8')
                    raise subprocess.CalledProcessError(1, 'node')

                with patch.object(importer, 'render_cover', wraps=RENDER_COVER), \
                        patch.object(importer.subprocess, 'run', side_effect=fail_renderer):
                    expected = importer.SubmissionError if attributed else subprocess.CalledProcessError
                    with self.assertRaises(expected) as error:
                        self.run_import(submission)
                if attributed:
                    self.assertIn('missing or unreadable dependencies', str(error.exception))
                    self.assertNotIn('private-engine-output', str(error.exception))
        self.assertFalse((self.root / 'docs/contrib').exists())

    def test_corrupt_uploaded_cover_reports_error_without_replacing_the_original(self):
        submission = issue()
        before = self.gallery.read_bytes()

        def fail_image(args, **kwargs):
            output = Path(args[args.index('--output-dir') + 1])
            output.mkdir()
            (output / 'report.json').write_text(json.dumps([{
                'slug': 'panel-one', 'status': 'failed', 'submissionError': True,
                'submissionReason': 'image-decode', 'error': 'private decoder output',
            }]), encoding='utf-8')
            raise subprocess.CalledProcessError(1, 'node')

        with patch.object(importer, 'render_cover', wraps=RENDER_COVER), \
                patch.object(importer.subprocess, 'run', side_effect=fail_image):
            with self.assertRaisesRegex(importer.SubmissionError, 'could not be decoded'):
                self.run_import(submission)
        self.assertEqual(self.gallery.read_bytes(), before)

    def test_invalid_svg_cover_is_rejected_instead_of_being_used_as_the_main_image(self):
        with self.assertRaisesRegex(ValueError, 'Cover image must be'):
            self.run_import(issue(**{'Thumbnail Image': '', 'Cover image':
                                    '![Trace](https://github.com/user-attachments/files/42/trace.svg)'}))
        self.assertFalse((self.root / 'docs/contrib').exists())

    def test_missing_model_never_falls_back_to_preview_or_comment_images(self):
        before = self.gallery.read_bytes()
        with self.assertRaisesRegex(ValueError, 'No unambiguous OpenSCAD'):
            self.run_import(issue(**{'Thumbnail Image': '', 'Design attachments': f'![Trace preview]({UPLOAD})'}))
        self.renderer.assert_not_called()
        self.assertEqual(self.gallery.read_bytes(), before)

    def test_source_selection_handles_bundled_dependencies_and_rejects_ambiguous_models(self):
        source = self.root / 'model.zip'
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr('design/main.scad', 'include <lib.scad>\npart();')
            bundle.writestr('design/lib.scad', 'module part() { cube(10); }')
            bundle.writestr('traced-object.svg', '<svg/>')
        attachments = [{'file': 'model.zip'}]
        with self.assertRaisesRegex(ValueError, 'No unambiguous OpenSCAD'):
            importer.prepare_source({}, attachments, self.root, self.root / 'ambiguous', required=True)
        selected, parameters = importer.prepare_source(
            {'OpenSCAD entry file': 'design/main.scad'}, attachments, self.root, self.root / 'selected', required=True)
        self.assertEqual(selected.name, 'main.scad')
        self.assertTrue((selected.parent / 'lib.scad').is_file())
        self.assertEqual(parameters, {})
        with self.assertRaisesRegex(ValueError, 'relative path'):
            importer.prepare_source({'OpenSCAD entry file': '../escape.scad'}, attachments,
                                    self.root, self.root / 'unsafe', required=True)

    def test_bundled_private_library_and_active_svg_are_not_published(self):
        with self.assertRaisesRegex(ValueError, 'not a shared MakerPanel library'):
            self.run_import(self.model_issue('include <private.scad>\ncube(1);', '<svg/>'))
        active = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        with self.assertRaisesRegex(ValueError, 'passive vector geometry'):
            self.run_import(self.model_issue('cube(1);', active))
        self.renderer.assert_not_called()
        self.assertFalse((self.root / 'docs/contrib').exists())

    def model_issue(self, scad, svg):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr('photo-fit.scad', scad)
            archive.writestr('traced-object.svg', svg)
        self.zip_bytes = buffer.getvalue()
        return issue(**{'Thumbnail Image': '', 'Design attachments': ZIP})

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
                    importer.explode_zip(source, self.root / 'extracted')
        source = self.root / 'bad.zip'
        member = zipfile.ZipInfo('link')
        member.external_attr = 0o120777 << 16
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr(member, '../escape')
        with self.assertRaisesRegex(ValueError, 'Unsafe ZIP'):
            importer.explode_zip(source, self.root / 'extracted')
        with zipfile.ZipFile(source, 'w') as bundle:
            bundle.writestr('a.txt', '123')
            bundle.writestr('A.txt', '456')
        with self.assertRaisesRegex(ValueError, 'Duplicate ZIP'):
            importer.explode_zip(source, self.root / 'duplicates')
        with patch.object(importer, 'MAX_FILE_BYTES', 2):
            with self.assertRaisesRegex(ValueError, 'oversized ZIP'):
                importer.explode_zip(source, self.root / 'oversized')

    def test_closure_requires_unchanged_approved_issue(self):
        self.run_import(issue())
        entry = self.entry()
        with patch.object(importer, 'api_json', return_value=issue()) as api:
            importer.close_imports([entry], self.root)
            self.assertEqual(api.call_args.kwargs, {
                'method': 'PATCH', 'data': {'state': 'closed', 'state_reason': 'completed'}})
        for change in ({'body': 'Changed'}, {'labels': [{'name': 'rejected'}]}):
            with patch.object(importer, 'api_json', return_value={**issue(), **change}) as api:
                with self.assertRaises(ValueError):
                    importer.close_imports([entry], self.root)
                self.assertEqual(api.call_count, 1)
        with patch.object(importer, 'api_json', return_value=issue()) as api, \
                patch.object(importer, 'api_list', return_value=[]):
            with self.assertRaisesRegex(ValueError, 'comments changed during import'):
                importer.close_imports([entry], self.root)
            self.assertEqual(api.call_count, 1)

    def test_closure_api_failure_never_reports_success(self):
        self.run_import(issue())
        entry = self.entry()
        def fail_on_close(path, **kwargs):
            if kwargs.get('method') == 'PATCH':
                raise OSError('GitHub refused issue closure')
            return issue()
        with patch.object(importer, 'api_json', side_effect=fail_on_close):
            with self.assertRaisesRegex(OSError, 'refused issue closure'):
                importer.close_imports([entry], self.root)

    def test_closure_is_idempotent_for_already_closed_items(self):
        self.run_import(issue())
        with patch.object(importer, 'api_json', return_value={**issue(), 'state': 'closed'}) as api:
            importer.close_imports([self.entry()], self.root)
            self.assertEqual(api.call_count, 1)

    def test_local_import_closes_after_writing_files_with_optional_scanning(self):
        events = []

        def issue_api(path, **kwargs):
            if kwargs.get('method') == 'PATCH':
                self.assertTrue((self.panel_folder(self.entry()) / 'cover.png').is_file())
                events.append('close')
            return issue()

        with patch.object(importer, 'ROOT', self.root), \
                patch.object(importer, 'select_issues', return_value=[issue()]), \
                patch.object(importer, 'scan_imports', side_effect=lambda *args: events.append('scan')), \
                patch.object(importer, 'api_json', side_effect=issue_api), \
                patch.object(subprocess, 'run') as command:
            importer.import_panels(1, 'scanner')
        self.assertEqual(events, ['scan', 'close'])
        self.assertFalse((self.contrib / 'panels').exists())
        command.assert_not_called()

    def test_default_command_imports_without_a_scanner(self):
        with patch.dict(os.environ), \
                patch('sys.argv', ['import-panels.py']), \
                patch.object(importer, 'ROOT', self.root), \
                patch.object(importer, 'check_gh_auth'), \
                patch.object(importer, 'select_issues', return_value=[issue()]), \
                patch.object(importer, 'close_imports') as close, \
                patch.object(importer, 'scan_imports') as scan, \
                patch.object(subprocess, 'check_output') as command:
            os.environ.pop('GITLEAKS_BIN', None)
            importer.main()
        self.assertTrue((self.panel_folder(self.entry()) / 'cover.png').is_file())
        close.assert_called_once()
        scan.assert_not_called()
        command.assert_not_called()

    def test_failed_cover_import_does_not_publish_or_close_the_batch(self):
        before = self.gallery.read_bytes()
        self.renderer.side_effect = [{'light': self.root / 'first.png'}, importer.SubmissionError('Cover failed')]
        (self.root / 'first.png').write_bytes(b'validated PNG')
        with patch.object(importer, 'ROOT', self.root), \
                patch.object(importer, 'select_issues', return_value=[issue(), issue(2)]), \
                patch.object(importer, 'close_imports') as close:
            with self.assertRaisesRegex(importer.SubmissionError, 'Cover failed'):
                importer.import_panels(None, None)
        self.assertEqual(self.gallery.read_bytes(), before)
        self.assertFalse((self.root / 'docs/contrib').exists())
        close.assert_not_called()


class LocalPanelCommandTests(unittest.TestCase):
    def test_existing_gh_login_is_used_without_prompting(self):
        response = subprocess.CompletedProcess([], 0, stdout='')
        with patch.object(importer.subprocess, 'run', return_value=response) as run, \
                patch.object(importer, 'urlopen') as http:
            importer.check_gh_auth()
        self.assertEqual(run.call_args.args[0], ['gh', 'auth', 'status', '--hostname', 'github.com'])
        self.assertTrue(run.call_args.kwargs['check'])
        http.assert_not_called()

    def test_missing_gh_or_login_stops_before_preparation_or_local_writes(self):
        for error, message in (
            (FileNotFoundError('gh'), 'Install GitHub CLI'),
            (subprocess.CalledProcessError(1, ['gh', 'auth', 'status']), 'not signed in'),
        ):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                with patch.object(importer, 'ROOT', root), \
                        patch.object(importer.subprocess, 'run', side_effect=error) as run, \
                        patch.object(importer, 'import_panels') as run_import, \
                        patch('sys.argv', ['import-panels.py']):
                    with self.assertRaisesRegex(RuntimeError, message) as failure:
                        importer.main()
                self.assertIn('gh auth login --hostname github.com', str(failure.exception))
                run.assert_called_once()
                run_import.assert_not_called()
                self.assertEqual(list(root.iterdir()), [])

    def test_gh_transport_uses_json_stdin_for_issue_updates_and_handles_empty_responses(self):
        result = subprocess.CompletedProcess([], 0, stdout='{"state":"closed"}')
        with patch.object(importer.subprocess, 'run', return_value=result) as run, \
                patch.object(importer, 'urlopen') as http:
            value = importer.api_json(
                'issues/7',
                method='PATCH', data={'state': 'closed', 'state_reason': 'completed'},
            )
        self.assertEqual(value, {'state': 'closed'})
        arguments, options = run.call_args
        self.assertEqual(arguments[0][:5], [
            'gh', 'api', '--hostname', 'github.com',
            f'repos/{importer.SOURCE_REPOSITORY}/issues/7',
        ])
        self.assertIn('PATCH', arguments[0])
        self.assertEqual(arguments[0][-2:], ['--input', '-'])
        self.assertEqual(json.loads(options['input']), {'state': 'closed', 'state_reason': 'completed'})
        self.assertTrue(options['check'])
        http.assert_not_called()
        with patch.object(importer.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout='')):
            self.assertIsNone(importer.api_json('issues/7/labels/approved', method='DELETE'))

    def test_gh_read_pagination_and_api_failures_are_not_hidden(self):
        pages = [subprocess.CompletedProcess([], 0, stdout=json.dumps([{'id': n} for n in range(100)])),
                 subprocess.CompletedProcess([], 0, stdout='[{"id":100}]')]
        with patch.object(importer.subprocess, 'run', side_effect=pages) as run:
            values = importer.api_list('issues', state='open', labels='approved')
        self.assertEqual(len(values), 101)
        self.assertIn('page=2', run.call_args.args[0][4])
        with patch.object(importer.subprocess, 'run', side_effect=subprocess.CalledProcessError(1, ['gh', 'api'])):
            with self.assertRaisesRegex(RuntimeError, 'GitHub CLI request failed'):
                importer.api_json('issues/7')

class SecretScanTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.gallery = self.root / 'gallery.json'
        self.assets = self.root / 'contrib'
        self.assets.mkdir()
        self.gallery.write_text('{"panels": []}', encoding='utf-8')
        (self.assets / 'panel.scad').write_text('cube(1);', encoding='utf-8')

    def test_logged_read_errors_block_publication_even_if_scanner_exits_zero(self):
        result = subprocess.CompletedProcess([], 0, stdout=b'', stderr=b'archive read failed')
        with patch.object(importer.subprocess, 'run', return_value=result):
            with self.assertRaisesRegex(RuntimeError, 'incomplete scan'):
                importer.scan_imports(self.gallery, self.assets)

    def test_detection_blocks_publication_without_echoing_scanner_output(self):
        result = subprocess.CompletedProcess([], 1, stdout=b'sensitive scanner output', stderr=b'')
        with patch.object(importer.subprocess, 'run', return_value=result):
            with self.assertRaises(RuntimeError) as error:
                importer.scan_imports(self.gallery, self.assets)
        self.assertNotIn('sensitive scanner output', str(error.exception))

    def test_missing_target_does_not_pass_a_partial_scan(self):
        self.gallery.unlink()
        with patch.object(importer.subprocess, 'run') as run:
            with self.assertRaises(FileNotFoundError):
                importer.scan_imports(self.gallery, self.assets)
            run.assert_not_called()

    @unittest.skipUnless(os.environ.get('GITLEAKS_BIN') or shutil.which('gitleaks'),
                         'Install Gitleaks to run secret-scanner integration checks.')
    def test_real_scanner_accepts_clean_files_and_blocks_credentials(self):
        executable = os.environ.get('GITLEAKS_BIN') or shutil.which('gitleaks')
        importer.scan_imports(self.gallery, self.assets, executable)
        # Synthetic, never-issued credentials are generated only in the temporary fixture.
        credential = 'ghp_' + ''.join(secrets.choice(string.ascii_letters + string.digits) for _ in range(36))
        submission = self.assets / 'panel.scad'
        submission.write_text(json.dumps({'body': credential}), encoding='utf-8')
        with self.assertRaisesRegex(RuntimeError, 'blocked publication') as error:
            importer.scan_imports(self.gallery, self.assets, executable)
        self.assertNotIn(credential, str(error.exception))


if __name__ == '__main__':
    unittest.main()
