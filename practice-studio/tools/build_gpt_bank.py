#!/usr/bin/env python3
"""Build the explicitly labeled GPT question bank without runtime dependencies.

Python 3 standard library plus Node.js and KaTeX are needed only when rebuilding.
Default input is the editable source snapshot next to this script. The generated
JavaScript contains native MathML, so browsers need no KaTeX download or fonts.
"""
from __future__ import annotations

import argparse
from collections import Counter
import html
import json
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT/'dist' if (ROOT/'dist/engine.js').is_file() else ROOT if (ROOT/'engine.js').is_file() else ROOT/'dist'
TOPICS = {
    'arithmetic': 'Arithmetic', 'number-theory': 'Arithmetic',
    'algebra': 'Algebra', 'geometry': 'Geometry', 'spatial': 'Geometry',
    'counting': 'Counting & Probability', 'probability': 'Counting & Probability',
    'data': 'Logic & Data', 'logic': 'Logic & Data',
}
SVG_TAGS = {'svg', 'g', 'rect', 'line', 'circle', 'polygon', 'polyline', 'path', 'text'}
SVG_ATTRS = {
    'viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r',
    'rx', 'points', 'd', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray',
    'fill-opacity', 'text-anchor', 'font-family', 'font-size',
}
MATH = re.compile(r'\$([^$]+)\$')


def safe_svg(value, question_id):
    if not value:
        return None
    if '<!DOCTYPE' in value.upper() or '<!ENTITY' in value.upper() or '<?' in value:
        raise ValueError(f'{question_id}: declarations are not permitted in figures')
    root = ET.fromstring(value)
    if root.tag != '{http://www.w3.org/2000/svg}svg':
        raise ValueError(f'{question_id}: expected an SVG root')
    for node in root.iter():
        if node.tag.split('}')[-1] not in SVG_TAGS:
            raise ValueError(f'{question_id}: unexpected SVG element {node.tag}')
        for key, val in node.attrib.items():
            if key not in SVG_ATTRS or re.search(r'url\s*\(|(?:https?|data|javascript):', val, re.I):
                raise ValueError(f'{question_id}: unsupported SVG attribute {key}')
    # An XML serializer may have emitted ns0:svg. HTML's fragment parser does
    # not use XML namespace declarations to recognize that prefixed tag, so
    # serialize those figures with the default SVG namespace before embedding.
    if re.search(r'<\/?[A-Za-z_][\w.-]*:', value):
        ET.register_namespace('', 'http://www.w3.org/2000/svg')
        return ET.tostring(root, encoding='unicode')
    return value


def fields(q):
    return [q['statement'], *q['choices'], q['solution'], q['pitfall_explanation'], q['coach_prompt']]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT/'tools/gpt-source-bank.json')
    parser.add_argument('--output', type=Path, default=RUNTIME/'gpt-data.js')
    parser.add_argument('--node', default='node')
    parser.add_argument('--katex-module', help='Optional absolute or relative path to a KaTeX ES module already installed in this development runtime')
    args = parser.parse_args()
    source = json.loads(args.source.read_text(encoding='utf-8'))
    questions = source['questions']
    if len(questions) != 375:
        raise ValueError('This edition must contain all 375 authored questions')
    expressions = set()
    ids = set()
    for q in questions:
        if q['id'] in ids or q['id'] != f"amc8-original-{q['mock_number']:02d}-{q['number']:02d}":
            raise ValueError('Duplicate or inconsistent question ID: ' + q['id'])
        ids.add(q['id'])
        if len(q['choices']) != 5 or not 0 <= q['answer_index'] < 5 or q['answer_letter'] != 'ABCDE'[q['answer_index']]:
            raise ValueError('Invalid choices or answer key: ' + q['id'])
        for text in fields(q):
            if text.count('$') % 2:
                raise ValueError('Unpaired math delimiter: ' + q['id'])
            expressions.update(MATH.findall(text))
    command = [args.node, str(ROOT/'tools/compile_gpt_math.mjs')]
    if args.katex_module:
        command += ['--katex-module', args.katex_module]
    result = subprocess.run(command, input=json.dumps(sorted(expressions)), text=True,
                            check=True, stdout=subprocess.PIPE)
    rendered = json.loads(result.stdout)

    def rich(text):
        parts = []
        end = 0
        for match in MATH.finditer(text):
            parts += [html.escape(text[end:match.start()], quote=True), rendered['expressions'][match.group(1)]]
            end = match.end()
        parts.append(html.escape(text[end:], quote=True))
        return ''.join(parts).replace('\n', '<br>')

    compiled = []
    for q in questions:
        number = q['number']
        compiled.append({
            'id': q['id'], 'contest': 'GPT', 'sourceType': 'gpt-generated',
            'sourceLabel': 'GPT-generated', 'generated': True,
            'mockNumber': q['mock_number'], 'number': number,
            'topic': TOPICS[q['primary_topic']], 'band': (number + 4)//5,
            'practiceTier': 'foundation' if number <= 10 else 'bridge' if number <= 15 else 'core',
            'stretchEligible': number >= 21,
            'patternYear': int(q['pattern_reference'].split('-')[1]),
            'patternReference': q['pattern_reference'],
            'statement': q['statement'], 'choices': q['choices'],
            'answer': q['answer_letter'], 'answerIndex': q['answer_index'], 'answerValue': q['answer_value'],
            'solution': q['solution'], 'pitfall': q['pitfall_explanation'], 'coachPrompt': q['coach_prompt'],
            'diagramSvg': safe_svg(q['diagram_svg'], q['id']), 'diagramAlt': q['diagram_alt'],
            'primaryTopic': q['primary_topic'], 'secondaryTopics': q['secondary_topics'],
            'problemType': q['problem_type'], 'techniques': q['techniques'],
            'primaryTrap': q['primary_trap'], 'secondaryTraps': q['secondary_traps'],
            'patternMatch': q['pattern_match'],
            'statementHtml': rich(q['statement']), 'choicesHtml': [rich(c) for c in q['choices']],
            'solutionHtml': rich(q['solution']), 'pitfallHtml': rich(q['pitfall_explanation']),
            'coachPromptHtml': rich(q['coach_prompt']),
        })
    compiled.sort(key=lambda q: (q['mockNumber'], q['number']))
    mocks = []
    for mock in range(1, 16):
        items = [q for q in compiled if q['mockNumber'] == mock]
        if [q['number'] for q in items] != list(range(1, 26)):
            raise ValueError(f'Mock {mock} is incomplete or out of order')
        mocks.append({'mockNumber': mock, 'label': f'GPT-generated Mock {mock:02d}',
                      'count': 25, 'minutes': 40, 'patternYear': items[0]['patternYear'],
                      'questionIds': [q['id'] for q in items]})
    meta = {
        'version': 1, 'contest': 'GPT', 'sourceType': 'gpt-generated', 'sourceLabel': 'GPT-generated',
        'title': 'GPT-generated AMC 8-style practice',
        'questionCount': len(compiled), 'mockCount': 15, 'questionsPerMock': 25, 'minutesPerMock': 40,
        'editorialDate': source['editorial_date'], 'mocks': mocks,
        'attribution': 'GPT-generated original practice. These are unofficial AMC 8-style problems, not real AMC contest questions.',
        'difficultyMethod': 'Topic, problem type, and core technique follow reviewed historical paper positions. Difficulty matching is editorial and has not been calibrated with student results.',
        'mathRendering': 'Native MathML compiled at build time with KaTeX ' + rendered['version'] + '; no runtime math library or external fonts.',
        'mathCompilerVersion': rendered['version'], 'uniqueMathExpressions': len(expressions),
        'diagramCount': sum(bool(q['diagramSvg']) for q in compiled),
        'practiceCounts': dict(Counter(q['practiceTier'] for q in compiled)),
        'topicCounts': dict(Counter(q['topic'] for q in compiled)),
        'privacy': 'Static educational content only. No learner profiles, attempts, timings, or other student data.',
    }
    payload = json.dumps({'meta': meta, 'questions': compiled}, ensure_ascii=False, separators=(',', ':'))
    payload = payload.replace('\u2028', '\\u2028').replace('\u2029', '\\u2029').replace('</script', '<\\/script')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text('/* GPT-generated original practice; native MathML and original SVGs. */\nwindow.GPT_BANK = ' + payload + ';\n', encoding='utf-8')
    print(json.dumps({'questions': len(compiled), 'mocks': len(mocks), 'diagrams': meta['diagramCount'],
                      'mathExpressions': len(expressions), 'katexVersion': rendered['version'],
                      'outputBytes': args.output.stat().st_size, 'output': str(args.output)}, indent=2))


if __name__ == '__main__':
    main()
