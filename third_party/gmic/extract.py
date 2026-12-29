"""Bundle only the fixed commands and their dependencies from the pinned G'MIC stdlib."""
from pathlib import Path
import re

text = Path('gmic_stdlib.gmic').read_text(encoding='utf-8')
commands = []
for command in ('channels', 'luminance', 'split_opacity', 'remove_opacity',
                'srgb2rgb', 'rgb2srgb', 'sepia', 'unsharp', 'pixelate'):
    match = re.search('^' + command + r' :[^\n]*(?:\n  [^\n]*)*', text, re.M)
    if not match:
        raise ValueError(f'Missing G’MIC command {command}')
    commands.append(match.group())
Path('filters.h').write_text('static const char filters[]=R"GMIC(\n' +
                             '\n'.join(commands) + '\n)GMIC";\n', encoding='utf-8')

# The desktop command dispatcher is too large for LLVM's WebAssembly control
# flow pass on modest build machines. Keep the upstream handlers for the
# above filters and their language primitives. No arbitrary script API is exposed.
keep = set('add append blur check crop cut done echo elif error fi fill foreach map mul '
           'norm normalize pass remove resize round shared skip split sub verbose'.split())
core = Path('gmic.cpp')
code = core.read_text(encoding='utf-8')
start, stop = code.index('      gmic_commands_a :'), code.index('      gmic_commands_others :')
dispatch = code[start:stop]
markers = list(re.finditer(r"^        (?:// '([^']+)'|goto gmic_commands_others;)", dispatch, re.M))
filtered = []
pos = 0
removed = set()
for marker, end in zip(markers, markers[1:]):
    name = marker.group(1)
    if name and name not in keep:
        filtered.append(dispatch[pos:marker.start()])
        pos = end.start()
        removed.add(name)
filtered.append(dispatch[pos:])
if not {'exec', 'network', 'output', 'camera'}.issubset(removed):
    raise ValueError('Unexpected command dispatcher in the pinned release')
core.write_text(code[:start] + ''.join(filtered) + code[stop:], encoding='utf-8')
