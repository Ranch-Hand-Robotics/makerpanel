# Copyright (c) 2026 Ranch Hand Robotics, LLC.
# SPDX-License-Identifier: MIT

"""Check Fusion preset resolution without requiring Autodesk's host runtime."""

import ast
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock


ROOT = Path(__file__).resolve().parents[1]
CONST_SPEC = importlib.util.spec_from_file_location(
    'fusion_constants', ROOT / 'fusion/lib/makerpanelUtils/const.py')
constants = importlib.util.module_from_spec(CONST_SPEC)
CONST_SPEC.loader.exec_module(constants)
ENTRY = ast.parse(
    (ROOT / 'fusion/commands/commandCreatePanel/entry.py').read_text(encoding='utf-8'))


class PresetState:
    def __init__(self):
        self.values = {}

    def initValue(self, key, value, input_type):
        self.values[key] = value

    def initValues(self, saved):
        for item in saved.values():
            self.values[item['id']] = item['value']

    def getState(self, key):
        return self.values[key]

    def updateValue(self, key, value):
        self.values[key] = value


class FusionDimensionsTests(unittest.TestCase):
    def command(self, preset=None, custom=12.85):
        namespace = {'const': constants}
        for node in ENTRY.body:
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant):
                for target in node.targets:
                    if isinstance(target, ast.Name):
                        namespace[target.id] = node.value.value
        saved = {}
        if preset is not None:
            for key, value in [
                (namespace['PANEL_HEIGHT_PRESET_INPUT'], preset),
                (namespace['PANEL_HEIGHT_CUSTOM_INPUT'], custom),
            ]:
                saved[key] = {'id': key, 'value': value, 'type': 'test'}
        namespace.update(
            uiState=PresetState(),
            adsk=SimpleNamespace(core=SimpleNamespace(**{
                name: SimpleNamespace(classType=lambda: 'test')
                for name in ['GroupCommandInput', 'StringValueCommandInput',
                             'DropDownCommandInput', 'ValueCommandInput',
                             'BoolValueCommandInput']
            })),
            configUtils=SimpleNamespace(readJsonConfig=lambda path: saved),
            UI_DEFAULTS_PATH='test.json',
            futil=SimpleNamespace(log=Mock()),
            CMD_NAME='MakerPanel',
        )
        functions = [node for node in ENTRY.body if isinstance(node, ast.FunctionDef)
                     and node.name in {'initUiState', '_height_cm'}]
        exec(compile(ast.Module(body=functions, type_ignores=[]), '<command>', 'exec'),
             namespace)
        namespace['initUiState']()
        namespace['futil'].log.assert_not_called()
        state = namespace['uiState']
        selected = state.getState(namespace['PANEL_HEIGHT_PRESET_INPUT'])
        custom = state.getState(namespace['PANEL_HEIGHT_CUSTOM_INPUT'])
        return selected, custom, namespace['_height_cm'](selected, custom)

    def test_factory_3u_preset_uses_three_units(self):
        selected, _, height = self.command()
        self.assertEqual(selected, '3U Panel (133.35 mm)')
        self.assertAlmostEqual(height, 3 * constants.U_UNIT)

    def test_saved_old_3u_selection_uses_corrected_preset(self):
        selected, custom, height = self.command('3U Panel (128.5 mm)')
        self.assertEqual(selected, '3U Panel (133.35 mm)')
        self.assertAlmostEqual(height, 13.335)
        self.assertEqual(custom, 12.85)

    def test_explicit_custom_height_is_not_migrated(self):
        selected, custom, height = self.command('Custom')
        self.assertEqual(selected, 'Custom')
        self.assertEqual(height, custom)
        self.assertEqual(height, 12.85)
