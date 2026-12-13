"""Find buttons that would have no accessible name.

A button counts when it has neither aria-label nor title and its children hold no
text a screen reader could read: only icons, and expressions that are not string
literals. `icon={<Plus />}` inside an attribute does not end the tag early.
"""
import pathlib
import re
import sys


def opening_tag(text, start):
    i = start
    depth = 0
    quote = None
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == quote and text[i - 1] != '\\':
                quote = None
        elif ch in '"\'':
            quote = ch
        elif ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
        elif ch == '>' and depth == 0:
            tag = text[start:i + 1]
            return tag, i + 1, tag.rstrip().endswith('/>')
        i += 1
    return None, None, False


def has_name(children):
    """True when the children contain visible text or a string literal."""
    if re.search(r'[\u0600-\u06FFA-Za-z0-9]', re.sub(r'<[^>]*>', ' ', children)):
        return True
    return bool(re.search(r"'[^']*[\u0600-\u06FFA-Za-z][^']*'", children))


def main():
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'frontend/src')
    hits = []
    for f in sorted(root.rglob('*.tsx')):
        text = f.read_text(encoding='utf-8')
        for m in re.finditer(r'<(Button|button)\b', text):
            name = m.group(1)
            tag, end, self_closing = opening_tag(text, m.start())
            if tag is None or 'aria-label' in tag or 'title=' in tag:
                continue
            if self_closing:
                if 'icon=' not in tag:
                    continue
            else:
                close = text.find(f'</{name}>', end)
                if close == -1:
                    continue
                if has_name(text[end:close]):
                    continue
            line = text[:m.start()].count('\n') + 1
            hits.append((str(f), line, ' '.join(tag.split())[:110]))
    print(len(hits))
    for f, line, tag in hits:
        print(f'{f}:{line} | {tag}')


if __name__ == '__main__':
    main()
