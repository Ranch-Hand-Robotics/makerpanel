"""MkDocs hooks for dynamic gallery generation."""

import json
import math
import os
import re
from pathlib import Path
from collections import defaultdict
from datetime import datetime, timezone
from urllib.parse import urlsplit

import yaml


EXAMPLES_DIR = Path('examples')
GALLERY_JSON_PATH = Path('docs/gallery.json')
EXAMPLE_PANEL_URL_PREFIX = 'https://github.com/Ranch-Hand-Robotics/makerpanel/tree/main/examples/'
DEFAULT_EXAMPLE_THUMBNAIL = 'images/makerpanel.png'
DEFAULT_PANEL_HARDWARE = [
    {
        'name': 'M3 T Nuts',
        'url': 'https://a.co/d/0g53iKBS',
        'notes': 'Order one per rail mounting hole. Verify the nut body fits your rail profile.',
    },
    {
        'name': 'M3-0.5x8mm Flat Head Screws',
        'url': 'https://a.co/d/0doZaJv7',
        'notes': 'Order one per rail mounting hole. Verify screw length and head fit for your panel and rail.',
    },
]

# Metadata for built-in examples that live under /examples.
EXAMPLE_OVERRIDES = {
    'joystick': {
        'title': 'Joystick Panel',
        'category': 'Digital I/O',
        'horizontalPitch': 17,
        'verticalUnits': 2,
        'scadFile': 'examples/joystick/design/joystick.scad',
        'description': 'Panel with a circular cutout for a SaiDian 4-axis mini joystick module. Laser-cuttable or 3D printable, with four M3 mounting holes.'
    },
    'lilygo_screen_4_7_s3': {
        'title': 'LilyGo Screen 4.7" S3 Panel',
        'category': 'Visual Feedback',
        'horizontalPitch': 26,
        'verticalUnits': 2,
        'scadFile': 'examples/lilygo_screen_4_7_s3/lilygo_screen.scad',
        'description': 'Panel for the LilyGo 4.7" S3 screen with a ribbon cable cutout for rear PCB/battery routing.'
    },
    'lilygo_t-encoder-pro': {
        'title': 'LilyGo T-Encoder Pro Panel',
        'category': 'Analog Control',
        'horizontalPitch': 9,
        'verticalUnits': 1,
        'scadFile': 'examples/lilygo_t-encoder-pro/design/lilygo_t-encoder-pro.scad',
        'description': 'Compact panel with a circular cutout for the LilyGo T-Encoder Pro rotary encoder.'
    },
    'iris_keyboard': {
        'title': 'Iris Keyboard Panel',
        'category': 'Digital I/O',
        'horizontalPitch': 35,
        'verticalUnits': 4,
        'scadFile': 'examples/iris_keyboard/IrisMakerPanel.scad',
        'description': 'Panel for mounting an Iris split keyboard, with an SVG-based keyboard cutout and MakerPanel-compatible mounting.'
    },
    'measure': {
        'title': 'Measurement Gauge',
        'category': 'Tools',
        'horizontalPitch': 35,
        'verticalUnits': 4,
        'scadFile': 'examples/measure/measure.scad',
        'description': '3D-printable gauge for verifying MakerPanel dimensions, HP spacing, and rack measurements.'
    },
    'mouse_panel': {
        'title': 'Mouse Pad Panel',
        'category': 'Tools',
        'horizontalPitch': 35,
        'scadFile': 'examples/mouse_panel/MousePadPanel.scad',
        'description': 'Flat mouse pad panel design for MakerPanel-compatible decks with laser-cut and 3D printable outputs.'
    },
    'rail_panel': {
        'title': 'MakerRail Panel',
        'category': 'Other',
        'horizontalPitch': 35,
        'verticalUnits': 2,
        'scadFile': 'examples/rail_panel/RailPanel.scad',
        'description': (
            'A full HP-by-U rack faceplate with integrated MakerRail '
            'slot rows and standard MakerPanel corner mounting holes.'
        )
    },
    'stud_compatible_panel': {
        'scadFile': 'examples/stud_compatible_panel/StudCompatiblePanel.scad',
    },
    'vent_panel': {
        'title': 'Vent Panel',
        'category': 'Other',
        'horizontalPitch': 35,
        'scadFile': 'examples/vent_panel/VentPanel.scad',
        'description': 'Configurable ventilation panel with circular, honeycomb, and isogrid patterns.'
    }
}


def _iso_now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')


def _title_from_slug(slug):
    return slug.replace('_', ' ').replace('-', ' ').title()


def _find_scad_url(slug):
    example_dir = EXAMPLES_DIR / slug
    if not example_dir.exists():
        return ''

    scad_files = sorted(example_dir.rglob('*.scad'))
    if not scad_files:
        return ''

    relative_scad = scad_files[0].relative_to(example_dir).as_posix()
    return f'examples/{slug}/{relative_scad}'


def _find_scad_assets(slug):
    """Find auxiliary files (e.g., SVG imports) for SCAD rendering."""
    example_dir = EXAMPLES_DIR / slug
    if not example_dir.exists():
        return []

    assets = []
    for path in sorted(example_dir.rglob('*')):
        if not path.is_file():
            continue
        if path.suffix.lower() not in {'.svg'}:
            continue
        assets.append(path.relative_to(example_dir).as_posix())

    return assets


def _find_scad_dimensions(slug, scad_file):
    """Read simple HP/U defaults from the example's SCAD source."""
    if not scad_file:
        return None, None

    scad_path = Path(scad_file)
    if not scad_path.exists():
        return None, None

    content = scad_path.read_text(encoding='utf-8')

    def read_number(names):
        for name in names:
            match = re.search(
                rf'\b{name}\s*=\s*([-+]?\d*\.?\d+)',
                content,
            )
            if match:
                return float(match.group(1))
        return None

    return (
        read_number(('horizontalPitch', 'horizontal_pitch', 'panel_hp')),
        read_number(('verticalUnits', 'vertical_units', 'panel_u')),
    )


def _find_scad_parts(scad_file):
    """Derive selector values from the primary source, never README metadata."""
    if not scad_file or not Path(scad_file).is_file():
        return []

    content = Path(scad_file).read_text(encoding='utf-8-sig')
    # Preserve strings and dropdown line comments while masking block comments.
    tokens = r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*[\s\S]*?\*/'
    content = re.sub(
        tokens,
        lambda m: re.sub(r'[^\n]', ' ', m.group())
        if m.group().startswith('/*') else m.group(),
        content,
    )
    dropdown = re.search(
        r'^[ \t]*part\s*=\s*"(?:\\.|[^"\\])*"[ \t]*;'
        r'[ \t]*//[ \t]*\[([^\]\r\n]*)\]',
        content, re.MULTILINE,
    )
    if dropdown:
        parts = [item.split(':', 1)[0].strip().strip('"')
                 for item in dropdown.group(1).split(',')]
    else:
        # Support literal string arrays without evaluating arbitrary SCAD.
        content = re.sub(
            tokens, lambda m: '' if m.group().startswith('//') else m.group(),
            content,
        )
        array = re.search(r'^[ \t]*parts?\s*=\s*(\[[^;]*?\])\s*;',
                          content, re.MULTILINE)
        if not array:
            return []
        try:
            parts = json.loads(array.group(1))
        except json.JSONDecodeError:
            return []
        if not all(isinstance(part, str) for part in parts):
            return []

    return list(dict.fromkeys(part for part in parts if part))


def _read_example_metadata(slug):
    """Read optional YAML front matter from an example's root README."""
    directory = EXAMPLES_DIR / slug
    if not directory.is_dir():
        return {}
    readmes = sorted(
        p for p in directory.iterdir()
        if p.is_file() and p.name.lower() == 'readme.md'
    )
    if not readmes:
        return {}
    filepath = readmes[0]
    lines = filepath.read_text(encoding='utf-8-sig').splitlines()
    if not lines or lines[0].strip() != '---':
        return {}
    end = next((i for i in range(1, len(lines))
                if lines[i].strip() == '---'), None)
    if end is None:
        raise ValueError(f'{filepath}: missing closing front matter delimiter')
    try:
        metadata = yaml.safe_load('\n'.join(lines[1:end]))
    except yaml.YAMLError as error:
        raise ValueError(f'{filepath}: invalid YAML front matter: {error}') from error
    if metadata is None:
        return {}
    if not isinstance(metadata, dict):
        raise ValueError(f'{filepath}: front matter must be a YAML mapping')

    result = {}
    for key in ('gallery', 'railMountingHardware'):
        if key in metadata:
            value = metadata[key]
            if not isinstance(value, bool):
                raise ValueError(f'{filepath}: {key} must be a boolean')
            result[key] = value
    for key in ('title', 'description', 'category', 'contributor'):
        value = metadata.get(key)
        if value is None:
            continue
        if not isinstance(value, str):
            raise ValueError(f'{filepath}: {key} must be text')
        if value.strip():
            result[key] = value.strip()
    for key in ('horizontalPitch', 'verticalUnits'):
        value = metadata.get(key)
        if value is None:
            continue
        if (isinstance(value, bool) or not isinstance(value, (int, float))
                or not math.isfinite(value) or value <= 0):
            raise ValueError(f'{filepath}: {key} must be a positive finite number')
        result[key] = value
    items = metadata.get('otherItemsNeeded')
    if items is not None:
        if not isinstance(items, list):
            raise ValueError(f'{filepath}: otherItemsNeeded must be a list')
        result['otherItemsNeeded'] = []
        for index, item in enumerate(items):
            location = f'{filepath}: otherItemsNeeded[{index}]'
            if not isinstance(item, dict):
                raise ValueError(f'{location} must be a mapping')
            normalized = {}
            for key in ('name', 'url'):
                value = item.get(key)
                if not isinstance(value, str) or not value.strip():
                    raise ValueError(f'{location}: {key} must be non-empty text')
                normalized[key] = value.strip()
            try:
                url = urlsplit(normalized['url'])
                url.port
            except ValueError as error:
                raise ValueError(f'{location}: invalid purchase URL') from error
            if (url.scheme not in ('http', 'https') or not url.hostname
                    or url.username is not None or url.password is not None
                    or re.search(r'\s', normalized['url'])):
                raise ValueError(f'{location}: url must be an absolute HTTP(S) purchase link')
            quantity = item.get('quantity')
            if quantity is not None:
                if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
                    raise ValueError(f'{location}: quantity must be a positive integer')
                normalized['quantity'] = quantity
            notes = item.get('notes')
            if notes is not None:
                if not isinstance(notes, str):
                    raise ValueError(f'{location}: notes must be text')
                if notes.strip():
                    normalized['notes'] = notes.strip()
            condition = item.get('when')
            if condition is not None:
                if not isinstance(condition, dict) or not condition:
                    raise ValueError(f'{location}: when must be a non-empty parameter mapping')
                for name, value in condition.items():
                    if not isinstance(name, str) or not re.fullmatch(r'[A-Za-z_$][\w$]*', name):
                        raise ValueError(f'{location}: when must use valid parameter names')
                    if (not isinstance(value, (str, bool, int, float))
                            or isinstance(value, (int, float)) and not math.isfinite(value)):
                        raise ValueError(f'{location}: when values must be text, booleans, or finite numbers')
                normalized['when'] = condition
            result['otherItemsNeeded'].append(normalized)
    return result


def _build_example_entry(slug, existing_entry=None):
    override = {**EXAMPLE_OVERRIDES.get(slug, {}),
                **_read_example_metadata(slug)}
    scad_file = override.get('scadFile') or _find_scad_url(slug)
    existing_entry = existing_entry if isinstance(existing_entry, dict) else {}

    existing_thumbnail = str(existing_entry.get('thumbnail', '')).strip()
    thumbnail = existing_thumbnail or DEFAULT_EXAMPLE_THUMBNAIL

    scad_hp, scad_u = _find_scad_dimensions(slug, scad_file)
    entry = {
        'slug': slug,
        'title': override.get('title', _title_from_slug(slug)),
        'category': override.get('category', 'Other'),
        'horizontalPitch': override.get('horizontalPitch', scad_hp),
        'verticalUnits': override.get('verticalUnits', scad_u),
        'contributor': override.get('contributor', 'Ranch Hand Robotics'),
        'description': override.get('description', 'Makerpanel example design.'),
        'thumbnail': thumbnail,
        'panel_url': f'{EXAMPLE_PANEL_URL_PREFIX}{slug}',
        'buy_url': '',
        'issue_number': 0
    }

    if 'otherItemsNeeded' in override:
        entry['otherItemsNeeded'] = override['otherItemsNeeded']

    if scad_file:
        entry['scadFile'] = scad_file

    scad_parts = _find_scad_parts(scad_file)
    if scad_parts:
        entry['scadParts'] = scad_parts
    if override.get('railMountingHardware', 'makerpanel' in scad_parts):
        entry['otherItemsNeeded'] = [
            *entry.get('otherItemsNeeded', []),
            *(dict(item) for item in DEFAULT_PANEL_HARDWARE),
        ]

    scad_assets = _find_scad_assets(slug)
    if scad_assets:
        entry['scadAssets'] = scad_assets

    existing_content = {
        key: value
        for key, value in existing_entry.items()
        if key != 'updated_at'
    }
    if existing_content == entry and existing_entry.get('updated_at'):
        entry['updated_at'] = existing_entry['updated_at']
    else:
        entry['updated_at'] = _iso_now()

    return entry


def sync_examples_into_gallery_json():
    """Upsert local /examples entries into docs/gallery.json before build."""
    if not EXAMPLES_DIR.exists() or not EXAMPLES_DIR.is_dir():
        print('MkDocs hook: examples directory not found, skipping gallery.json example sync.')
        return

    payload = {'version': 1, 'updated_at': _iso_now(), 'panels': []}
    if GALLERY_JSON_PATH.exists():
        with open(GALLERY_JSON_PATH, 'r', encoding='utf-8') as f:
            existing = json.load(f)
            if isinstance(existing, dict):
                payload = existing

    original_version = payload.get('version')
    original_panels = payload.get('panels')

    panels = payload.get('panels', [])
    if not isinstance(panels, list):
        panels = []

    example_slugs = sorted(
        item.name
        for item in EXAMPLES_DIR.iterdir()
        if item.is_dir() and not item.name.startswith('.')
    )

    if not example_slugs:
        print('MkDocs hook: no example directories found, skipping gallery.json example sync.')
        return

    example_slugs = [
        slug for slug in example_slugs
        if _read_example_metadata(slug).get('gallery', True)
    ]

    entry_by_slug = {entry.get('slug'): entry for entry in panels if isinstance(entry, dict) and entry.get('slug')}

    for slug in example_slugs:
        existing_entry = entry_by_slug.get(slug)
        entry_by_slug[slug] = _build_example_entry(slug, existing_entry)

    # Remove stale auto-managed example entries for directories that no longer exist.
    for slug, entry in list(entry_by_slug.items()):
        if not isinstance(entry, dict):
            continue
        panel_url = str(entry.get('panel_url', ''))
        is_example_entry = panel_url.startswith(EXAMPLE_PANEL_URL_PREFIX)
        if is_example_entry and slug not in example_slugs:
            del entry_by_slug[slug]

    updated_panels = sorted(entry_by_slug.values(), key=lambda panel: str(panel.get('title', '')).lower())

    if original_version == 1 and original_panels == updated_panels:
        print(f'MkDocs hook: {GALLERY_JSON_PATH} is already current.')
        return

    payload['panels'] = updated_panels
    payload['version'] = 1
    payload['updated_at'] = _iso_now()

    with open(GALLERY_JSON_PATH, 'w', encoding='utf-8') as f:
        json.dump(payload, f, indent=2)
        f.write('\n')

    print(f'MkDocs hook: synced {len(example_slugs)} examples into {GALLERY_JSON_PATH}.')


def parse_panel_metadata(filepath):
    """Extract metadata from a panel markdown file."""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Extract front matter if present
    metadata = {}
    if content.startswith('---'):
        parts = content.split('---', 2)
        if len(parts) >= 3:
            frontmatter = parts[1].strip()
            for line in frontmatter.split('\n'):
                if ':' in line:
                    key, value = line.split(':', 1)
                    metadata[key.strip()] = value.strip().strip('"\'')
    
    # Fallback: extract from content if no front matter
    if not metadata:
        # Extract title (first H1)
        title_match = re.search(r'^#\s+(.+)$', content, re.MULTILINE)
        if title_match:
            metadata['title'] = title_match.group(1)
        
        # Extract overview
        overview_match = re.search(r'## Overview\s+(.+?)(?=\n##|\n\n##|\Z)', content, re.DOTALL)
        if overview_match:
            desc = overview_match.group(1).strip()
            # Get first sentence or line
            metadata['description'] = desc.split('\n')[0].strip()
        
        # Extract specifications
        specs_match = re.search(r'##\s+Specifications.+?-\s+\*\*Size\*\*:\s*([^\n]+)', content, re.DOTALL)
        if specs_match:
            metadata['size'] = specs_match.group(1).strip()
    
    return metadata


def generate_gallery_categories(panels_dir):
    """Generate gallery content organized by categories."""
    panels = []
    
    # Read all index.md files from panel subdirectories
    for panel_subdir in Path(panels_dir).iterdir():
        if not panel_subdir.is_dir():
            continue
        
        panel_file = panel_subdir / 'index.md'
        if not panel_file.exists():
            continue
        
        metadata = parse_panel_metadata(panel_file)
        
        # Use directory name as panel identifier
        panel_name = panel_subdir.name
        
        # Infer category based on keywords or explicit metadata
        category = metadata.get('category', '')
        if not category:
            if 'pot' in panel_name or 'potentiometer' in panel_name.lower():
                category = 'Analog Control'
            elif 'led' in panel_name or 'indicator' in panel_name.lower():
                category = 'Visual Feedback'
            elif 'usb' in panel_name or 'hub' in panel_name.lower():
                category = 'Connectivity'
            else:
                category = 'Other'
        
        # Get thumbnail - convert relative paths to absolute gallery context
        # Panel front matter has relative path (images/thumb.svg), need full path for gallery
        thumbnail_raw = metadata.get('thumbnail', f'images/thumb.svg')
        if thumbnail_raw.startswith('images/'):
            # Convert relative panel path to gallery-relative path
            thumbnail = f'panels/{panel_name}/{thumbnail_raw}'
        else:
            # Use path as-is if already absolute or custom
            thumbnail = thumbnail_raw
        
        panels.append({
            'filename': panel_name,
            'title': metadata.get('title', panel_name.replace('-', ' ').title()),
            'category': category,
            'size': metadata.get('size', 'Unknown'),
            'contributor': metadata.get('contributor', metadata.get('author', 'Community')),
            'description': metadata.get('description', ''),
            'thumbnail': thumbnail,
            'buy_url': metadata.get('buy_url', metadata.get('purchase_url', ''))
        })
    
    # Group by category
    categories = defaultdict(list)
    for panel in panels:
        categories[panel['category']].append(panel)
    
    # Define category order
    category_order = ['Analog Control', 'Visual Feedback', 'Connectivity', 'Digital I/O', 'Audio', 'Power', 'Other']
    
    return categories, category_order, panels


def on_page_markdown(markdown, page, config, files):
    """Keep markdown unchanged; gallery content is now rendered client-side from gallery.json."""
    return markdown


def on_config(config):
    """MkDocs lifecycle hook: sync example panels before build."""
    sync_examples_into_gallery_json()
    return config
