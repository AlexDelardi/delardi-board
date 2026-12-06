# The tool list for the kit (ui/registry.js with ui/registry.json as its built-in copy). Every tool's build.py calls
# registry_js() and inlines the result after ui/hub.js and before ui/tools.js; ui/inline_hub.py puts it into the home page.
import json
import pathlib

UI = pathlib.Path(__file__).resolve().parent
MARK = '/*__KIT_REGISTRY__*/[]'


def registry_js():
    src = (UI / 'registry.js').read_text(encoding='utf-8')
    assert src.count(MARK) == 1, 'the registry marker must appear exactly once in ui/registry.js'
    data = json.loads((UI / 'registry.json').read_text(encoding='utf-8'))
    assert isinstance(data, list) and data, 'ui/registry.json must be a non-empty list'
    # one line; "</" and U+2028/2029 cannot end a script or a string early
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    text = text.replace('</', '<\\/').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    return src.replace(MARK, text)
