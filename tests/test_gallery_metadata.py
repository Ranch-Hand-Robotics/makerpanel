# Copyright (c) 2026 Ranch Hand Robotics, LLC.
# SPDX-License-Identifier: MIT

"""Exercise the actual gallery hook with isolated example directories."""

import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('gallery_hooks', ROOT / '.github/hooks.py')
hooks = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(hooks)


class GalleryMetadataTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.examples = self.root / 'examples'
        self.example = self.examples / 'sample'
        self.example.mkdir(parents=True)
        self.readme = self.example / 'README.md'
        for name, value in (
            ('EXAMPLES_DIR', self.examples),
            ('GALLERY_JSON_PATH', self.root / 'gallery.json'),
            ('EXAMPLE_OVERRIDES', {}),
        ):
            patcher = patch.object(hooks, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def write(self, text):
        self.readme.write_text(text, encoding='utf-8')

    def test_missing_and_plain_readmes_preserve_defaults(self):
        for text in (None, '# Sample\n\nOrdinary prose.\n---\nMore text.'):
            if text is not None:
                self.write(text)
            entry = hooks._build_example_entry('sample')
            self.assertEqual(entry['description'], 'Makerpanel example design.')

    def test_yaml_strings_multiline_and_dimensions_override_defaults(self):
        hooks.EXAMPLE_OVERRIDES['sample'] = {'title': 'Old', 'category': 'Tools'}
        self.write('---\ntitle: "New: title"\ndescription: >-\n'
                   '  First line\n  second line.\ncontributor: Maker\n'
                   'horizontalPitch: 12\nverticalUnits: 2.5\n---\n# Body')
        entry = hooks._build_example_entry('sample')
        self.assertEqual(entry['title'], 'New: title')
        self.assertEqual(entry['description'], 'First line second line.')
        self.assertEqual(entry['category'], 'Tools')
        self.assertEqual(entry['contributor'], 'Maker')
        self.assertEqual(entry['horizontalPitch'], 12)
        self.assertEqual(entry['verticalUnits'], 2.5)

    def test_bom_crlf_lowercase_readme_and_unrelated_keys(self):
        self.readme = self.example / 'readme.md'
        self.write('\ufeff---\r\ntitle: Sample\r\ncustom: [a, b]\r\n---\r\n')
        self.assertEqual(hooks._read_example_metadata('sample'), {'title': 'Sample'})

    def test_other_items_are_normalized_into_manifest_and_removed_when_omitted(self):
        self.write('---\notherItemsNeeded:\n'
                   '  - name: " Joystick "\n'
                   '    url: " https://link.amazon/B0fko0yZH "\n'
                   '    quantity: 2\n'
                   '    notes: " Measure before assembly. "\n---\n')
        entry = hooks._build_example_entry('sample')
        self.assertEqual(entry['otherItemsNeeded'], [{
            'name': 'Joystick', 'url': 'https://link.amazon/B0fko0yZH',
            'quantity': 2, 'notes': 'Measure before assembly.',
        }])
        hooks.GALLERY_JSON_PATH.write_text(
            json.dumps({'version': 1, 'panels': [entry]}), encoding='utf-8')
        hooks.sync_examples_into_gallery_json()
        first = hooks.GALLERY_JSON_PATH.read_bytes()
        hooks.sync_examples_into_gallery_json()
        self.assertEqual(hooks.GALLERY_JSON_PATH.read_bytes(), first)
        self.write('---\ntitle: Sample\n---\n')
        self.assertNotIn('otherItemsNeeded', hooks._build_example_entry('sample', entry))

    def test_invalid_other_items_fail_with_filename_and_item_index(self):
        for item in ('[]', '{name: Item}', '{url: "https://example.com"}',
                     '{name: Item, url: "javascript:alert(1)"}',
                     '{name: Item, url: "//example.com"}',
                     '{name: Item, url: "https://user:pass@example.com"}',
                     '{name: Item, url: "https://example.com:bad"}',
                     '{name: Item, url: "https://example .com"}',
                     '{name: Item, url: "https://example.com", quantity: true}',
                     '{name: Item, url: "https://example.com", quantity: 0}',
                     '{name: Item, url: "https://example.com", notes: []}'):
            with self.subTest(item=item):
                self.write(f'---\notherItemsNeeded:\n  - {item}\n---\n')
                with self.assertRaisesRegex(ValueError, r'README.md: otherItemsNeeded\[0\]'):
                    hooks._build_example_entry('sample')
        self.write('---\notherItemsNeeded: wrong\n---\n')
        with self.assertRaisesRegex(ValueError, 'otherItemsNeeded must be a list'):
            hooks._build_example_entry('sample')

    def test_manufacturing_note_syncs_and_removal_preserves_external_notes(self):
        self.write('---\nmanufacturingNote: >-\n'
                   '  Laser-cut only;\n  not suitable for 3D printing.\n---\n')
        entry = hooks._build_example_entry('sample')
        self.assertEqual(entry['manufacturingNote'],
                         'Laser-cut only; not suitable for 3D printing.')
        external = {'slug': 'external', 'panel_url': 'https://example.com/panel',
                    'manufacturingNote': 'Use sheet metal.'}
        hooks.GALLERY_JSON_PATH.write_text(
            json.dumps({'version': 1, 'panels': [entry, external]}), encoding='utf-8')
        hooks.sync_examples_into_gallery_json()
        first = hooks.GALLERY_JSON_PATH.read_bytes()
        hooks.sync_examples_into_gallery_json()
        self.assertEqual(hooks.GALLERY_JSON_PATH.read_bytes(), first)
        self.write('# Sample\n')
        hooks.sync_examples_into_gallery_json()
        entries = {p['slug']: p for p in json.loads(
            hooks.GALLERY_JSON_PATH.read_text(encoding='utf-8'))['panels']}
        self.assertNotIn('manufacturingNote', entries['sample'])
        self.assertEqual(entries['external'], external)

    def test_purchase_conditions_are_preserved_and_invalid_conditions_fail(self):
        self.write('---\notherItemsNeeded:\n'
                   '  - name: Module\n    url: https://example.com/module\n'
                   '    when: {module_type: 6_key, enabled: true, count: 2}\n---\n')
        item = hooks._build_example_entry('sample')['otherItemsNeeded'][0]
        self.assertEqual(item['when'], {'module_type': '6_key', 'enabled': True, 'count': 2})
        for condition in ('[]', '{}', 'wrong', '{bad-name: value}',
                          '{module_type: [6_key]}', '{count: .inf}'):
            with self.subTest(condition=condition):
                self.write('---\notherItemsNeeded:\n'
                           '  - name: Module\n    url: https://example.com/module\n'
                           f'    when: {condition}\n---\n')
                with self.assertRaisesRegex(ValueError, r'README.md: otherItemsNeeded\[0\]: when'):
                    hooks._build_example_entry('sample')

    def test_mounting_parts_only_show_explicit_purchase_items(self):
        scad = self.example / 'sample.scad'
        hooks.EXAMPLE_OVERRIDES['sample'] = {'scadFile': str(scad)}
        scad.write_text('part = "makerpanel"; // [makerpanel]\n', encoding='utf-8')
        self.write('---\notherItemsNeeded:\n'
                   '  - name: Module\n    url: https://example.com/module\n---\n')
        entry = hooks._build_example_entry('sample')
        self.assertEqual([item['url'] for item in entry['otherItemsNeeded']], [
            'https://example.com/module',
        ])
        self.assertEqual(hooks._build_example_entry('sample', entry)['otherItemsNeeded'],
                         entry['otherItemsNeeded'])
        self.write('# Mounting panel\n')
        self.assertNotIn('otherItemsNeeded', hooks._build_example_entry('sample', entry))
        self.write('---\notherItemsNeeded: []\n---\n')
        self.assertEqual(hooks._build_example_entry('sample', entry)['otherItemsNeeded'], [])
        scad.write_text('part = "helper"; // [helper]\n', encoding='utf-8')
        self.write('# Helper\n')
        self.assertNotIn('otherItemsNeeded', hooks._build_example_entry('sample'))

    def test_blank_null_and_empty_metadata_keep_fallbacks(self):
        hooks.EXAMPLE_OVERRIDES['sample'] = {'description': 'Existing'}
        for header in ('', 'description: null', 'description: "  "'):
            self.write(f'---\n{header}\n---\n')
            self.assertEqual(hooks._build_example_entry('sample')['description'],
                             'Existing')

    def test_invalid_metadata_fails_with_filename(self):
        for header in ('title: [bad', '- list', 'title: 123',
                       'description: false', 'category: [Tools]',
                       'contributor: {}', 'manufacturingNote: [laser]',
                       'manufacturingNote: false', 'verticalUnits: true',
                       'horizontalPitch: "12"', 'verticalUnits: 0',
                       'horizontalPitch: -1', 'verticalUnits: .nan',
                       'verticalUnits: .inf', '!!python/object:unsafe {}'):
            with self.subTest(header=header):
                self.write(f'---\n{header}\n---\n')
                with self.assertRaisesRegex(ValueError, 'README.md'):
                    hooks._build_example_entry('sample')
        self.write('---\ntitle: missing end')
        with self.assertRaisesRegex(ValueError, 'closing front matter'):
            hooks._build_example_entry('sample')

    def test_sync_is_idempotent_preserves_uploads_and_non_examples(self):
        self.write('---\ndescription: Useful description\n---\n')
        payload = {'version': 1, 'panels': [
            {'slug': 'sample', 'thumbnail': 'images/upload.png'},
            {'slug': 'community', 'title': 'Community', 'description': 'Keep me'},
            {'slug': 'removed', 'title': 'Removed example',
             'panel_url': f'{hooks.EXAMPLE_PANEL_URL_PREFIX}removed'},
        ]}
        hooks.GALLERY_JSON_PATH.write_text(json.dumps(payload), encoding='utf-8')
        hooks.sync_examples_into_gallery_json()
        first = hooks.GALLERY_JSON_PATH.read_bytes()
        hooks.sync_examples_into_gallery_json()
        self.assertEqual(hooks.GALLERY_JSON_PATH.read_bytes(), first)
        entries = {p['slug']: p for p in json.loads(first)['panels']}
        self.assertNotIn('removed', entries)
        self.assertEqual(entries['sample']['description'], 'Useful description')
        self.assertEqual(entries['sample']['thumbnail'], 'images/upload.png')
        self.assertEqual(entries['community'], payload['panels'][1])
        self.write('---\ndescription: Updated description\n---\n')
        hooks.sync_examples_into_gallery_json()
        self.assertIn('Updated description',
                      hooks.GALLERY_JSON_PATH.read_text(encoding='utf-8'))

    def test_readme_leaves_scad_dimension_discovery_enabled(self):
        scad = self.example / 'sample.scad'
        scad.write_text('horizontalPitch = 12;\nverticalUnits = 3;', encoding='utf-8')
        self.write('---\ntitle: Sample panel\n---\n')
        with patch.object(hooks, '_find_scad_url', return_value=str(scad)):
            entry = hooks._build_example_entry('sample')
        self.assertEqual(entry['horizontalPitch'], 12)
        self.assertEqual(entry['verticalUnits'], 3)

    def test_gallery_opt_out_removes_listing_without_removing_source(self):
        scad = self.example / 'sample.scad'
        scad.write_text('cube(1);\n', encoding='utf-8')
        self.write('---\ntitle: Sample\n---\n')
        hooks.sync_examples_into_gallery_json()
        self.write('---\ngallery: false\n---\n')
        hooks.sync_examples_into_gallery_json()
        hidden = hooks.GALLERY_JSON_PATH.read_bytes()
        self.assertEqual(json.loads(hidden)['panels'], [])
        self.assertTrue(scad.is_file())
        hooks.sync_examples_into_gallery_json()
        self.assertEqual(hooks.GALLERY_JSON_PATH.read_bytes(), hidden)
        self.write('---\ngallery: true\n---\n')
        hooks.sync_examples_into_gallery_json()
        self.assertEqual(json.loads(hooks.GALLERY_JSON_PATH.read_bytes())['panels'][0]['slug'],
                         'sample')
        for value in ('"false"', 'null', '0'):
            self.write(f'---\ngallery: {value}\n---\n')
            with self.assertRaisesRegex(ValueError, 'gallery must be a boolean'):
                hooks.sync_examples_into_gallery_json()

    def test_parts_follow_primary_dropdown_not_metadata_or_helpers(self):
        scad = self.example / 'sample.scad'
        helper = self.example / 'helper.scad'
        helper.write_text('part = "helper"; // [helper]\n', encoding='utf-8')
        self.write('---\nscadParts: [stale]\nmountingPart: wrong\n---\n')
        hooks.EXAMPLE_OVERRIDES['sample'] = {
            'scadFile': str(scad), 'scadParts': ['stale'],
        }
        scad.write_text(
            '// part = "wrong"; // [wrong]\n'
            '/*\npart = "wrong"; // [wrong]\n*/\n'
            'part = "assembly"; // [assembly: Preview, '
            'makerpanel: Mounting panel, panel_2d, makerpanel]\n',
            encoding='utf-8',
        )
        entry = hooks._build_example_entry('sample')
        self.assertEqual(entry['scadParts'],
                         ['assembly', 'makerpanel', 'panel_2d'])
        self.assertNotIn('mountingPart', entry)
        scad.write_text('part = "makerpanel"; // [makerpanel]\n',
                        encoding='utf-8')
        updated = hooks._build_example_entry('sample', entry)
        self.assertEqual(updated['scadParts'], ['makerpanel'])
        scad.write_text('cube(1);\n', encoding='utf-8')
        self.assertNotIn('scadParts', hooks._build_example_entry('sample', updated))

    def test_literal_part_arrays(self):
        scad = self.example / 'sample.scad'
        hooks.EXAMPLE_OVERRIDES['sample'] = {'scadFile': str(scad)}
        for name in ('part', 'parts'):
            with self.subTest(name=name):
                scad.write_text(
                    f'{name} = [\n"assembly", // Preview\n'
                    '"makerpanel", /* Mount */ "assembly"\n];\n',
                    encoding='utf-8',
                )
                self.assertEqual(hooks._build_example_entry('sample')['scadParts'],
                                 ['assembly', 'makerpanel'])

    def test_missing_or_unsupported_selectors_do_not_invent_parts(self):
        scad = self.example / 'sample.scad'
        hooks.EXAMPLE_OVERRIDES['sample'] = {'scadFile': str(scad)}
        self.assertNotIn('scadParts', hooks._build_example_entry('sample'))
        for source in ('cube(1);', 'part = "assembly";',
                       'parts = [some_variable];', 'parts = [1, 2];',
                       'parts = [];', '// parts = ["wrong"];'):
            with self.subTest(source=source):
                scad.write_text(source, encoding='utf-8')
                self.assertNotIn('scadParts', hooks._build_example_entry('sample'))


class BuiltInCatalogPartsTests(unittest.TestCase):
    def test_actual_catalog_parts_and_idempotence(self):
        previous_cwd = Path.cwd()
        self.addCleanup(os.chdir, previous_cwd)
        os.chdir(ROOT)
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(hooks, 'EXAMPLES_DIR', ROOT / 'examples'), \
             patch.object(hooks, 'GALLERY_JSON_PATH',
                          Path(directory) / 'gallery.json'), \
             patch.object(hooks, '_iso_now', return_value='2026-01-01T00:00:00Z'):
            hooks.sync_examples_into_gallery_json()
            first = hooks.GALLERY_JSON_PATH.read_bytes()
            entries = {p['slug']: p for p in json.loads(first)['panels']}
            mounting_samples = {
                'makerstack_control_box', 'mission_panel',
                'Antenna', 'grid_plate', 'iris_keyboard', 'joystick',
                'lilygo_screen_4_7_s3', 'lilygo_t-encoder-pro',
                'articulated_monitor_panel', 'fixed_monitor_panel',
                'generic_keyboard_panel', 'blank_panel', 'mount_panel',
                'prime79_panel', 'rail_panel',
                'power_panel',
                'streamdeck_panel', 'stud_compatible_panel',
                'switch_panel', 'trackball_panel', 'vent_panel',
            }
            self.assertEqual(set(entries), mounting_samples)
            for slug in mounting_samples:
                with self.subTest(slug=slug):
                    self.assertIn('makerpanel', entries[slug]['scadParts'])
                    self.assertNotIn('mountingPart', entries[slug])
            monitor = entries['articulated_monitor_panel']
            self.assertEqual(monitor['title'], 'Articulated Monitor Panel')
            self.assertEqual(monitor['scadFile'],
                             'examples/articulated_monitor_panel/monitor.scad')
            self.assertEqual(monitor['scadParts'],
                             ['assembly', 'makerpanel', 'vesa_panel',
                              'brace', 'brace_2d'])
            self.assertNotIn('monitor_panel', entries)
            blank = entries['blank_panel']
            self.assertEqual(blank['title'], 'Blank Panel')
            self.assertEqual(blank['category'], 'Other')
            self.assertEqual(blank['scadFile'],
                             'examples/blank_panel/blank_panel.scad')
            self.assertEqual(blank['scadParts'],
                             ['makerpanel', 'panel_2d', 'assembly'])
            self.assertNotIn('mouse_panel', entries)
            fixed = entries['fixed_monitor_panel']
            self.assertEqual(fixed['title'], 'Fixed Monitor Panel')
            self.assertEqual(fixed['category'], 'Monitor')
            self.assertEqual(fixed['horizontalPitch'], 55)
            self.assertEqual(fixed['verticalUnits'], 4)
            self.assertEqual(fixed['scadFile'],
                             'examples/fixed_monitor_panel/fixed_monitor_panel.scad')
            self.assertEqual(fixed['scadParts'], ['assembly', 'makerpanel', 'bottom'])
            keyboard = entries['generic_keyboard_panel']
            self.assertEqual(keyboard['title'], 'Generic Keyboard Panel')
            self.assertEqual(keyboard['category'], 'Keyboard')
            self.assertEqual(keyboard['horizontalPitch'], 66)
            self.assertEqual(keyboard['verticalUnits'], 3.5)
            self.assertEqual(keyboard['scadFile'],
                             'examples/generic_keyboard_panel/generic_keyboard_panel.scad')
            self.assertEqual(keyboard['scadParts'], ['assembly', 'makerpanel', 'bottom'])
            stud = entries['stud_compatible_panel']
            self.assertEqual(stud['title'], 'Stud Compatible Panel')
            self.assertEqual(stud['category'], 'Other')
            self.assertEqual(stud['horizontalPitch'], 35)
            self.assertEqual(stud['verticalUnits'], 1)
            self.assertEqual(stud['scadFile'],
                             'examples/stud_compatible_panel/StudCompatiblePanel.scad')
            self.assertEqual(stud['scadParts'], ['makerpanel', 'panel_2d'])
            self.assertIn('selectable 8 mm-pitch studs or retaining pin holes',
                          stud['description'])
            power = entries['power_panel']
            self.assertEqual(power['category'], 'Power')
            self.assertEqual(power['horizontalPitch'], 20)
            self.assertEqual(power['verticalUnits'], 1)
            self.assertEqual(power['scadFile'],
                             'examples/power_panel/PowerPanel.scad')
            self.assertEqual(power['scadParts'],
                             ['assembly', 'makerpanel', 'panel_2d', 'outer', 'inner'])
            grid = entries['grid_plate']
            self.assertEqual(grid['title'], 'Grid Plate MakerPanel')
            self.assertEqual(grid['horizontalPitch'], 35)
            self.assertEqual(grid['verticalUnits'], 3)
            self.assertEqual(grid['scadFile'],
                             'examples/grid_plate/GridPlate.scad')
            self.assertEqual(grid['scadParts'], ['makerpanel', 'panel_2d'])
            encoder = entries['lilygo_t-encoder-pro']
            self.assertEqual(encoder['scadFile'],
                             'examples/lilygo_t-encoder-pro/design/'
                             'lilygo_t-encoder-pro.scad')
            self.assertTrue((ROOT / encoder['scadFile']).is_file())
            with patch.object(hooks, '_iso_now',
                              return_value='2026-01-02T00:00:00Z'):
                hooks.sync_examples_into_gallery_json()
            self.assertEqual(hooks.GALLERY_JSON_PATH.read_bytes(), first)


class BuiltInPanelDefaultsTests(unittest.TestCase):
    def test_blank_and_vent_heights_follow_scad(self):
        for slug in ('blank_panel', 'vent_panel'):
            with self.subTest(slug=slug):
                override = hooks.EXAMPLE_OVERRIDES[slug]
                self.assertNotIn('verticalUnits', override)
                absolute_override = {
                    **override,
                    'scadFile': str(ROOT / override['scadFile']),
                }
                with patch.object(hooks, 'EXAMPLES_DIR', ROOT / 'examples'), \
                     patch.dict(hooks.EXAMPLE_OVERRIDES,
                                {slug: absolute_override}):
                    entry = hooks._build_example_entry(slug)
                    self.assertEqual(entry['verticalUnits'], 4)
                    with patch.object(hooks, '_find_scad_dimensions',
                                      return_value=(35, 6)):
                        updated = hooks._build_example_entry(slug)
                    self.assertEqual(updated['verticalUnits'], 6)


if __name__ == '__main__':
    unittest.main()