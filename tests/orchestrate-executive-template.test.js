const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const fixtures = path.join(__dirname, 'fixtures/executive-template');
const date = '2031-02-03';
const generator = 'scripts/orchestrate-executive-template.js';
const wrapper = 'scripts/run-governance-flow.js';

function fixture(context) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'executive-report-test-'));
  context.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(fixtures, dir, { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'synthetic-config.json'), 'utf8'));
  const configPath = path.join(dir, 'config.json');
  const output = path.join(dir, 'output');
  let latestReport;
  const save = () => fs.writeFileSync(configPath, JSON.stringify(config));
  save();
  const run = (extra = [], script = generator) => {
    save();
    const defaults = [`--config=${configPath}`, `--date=${date}`, `--output-dir=${output}`]
      .filter((arg) => !extra.some((override) => override.split('=')[0] === arg.split('=')[0]));
    const result = spawnSync(process.execPath, [
      path.join(root, script), ...defaults, ...extra
    ], { encoding: 'utf8', cwd: dir });
    const match = result.stdout?.match(/^Generated report directory: (.+)$/m);
    if (match) latestReport = match[1];
    return result;
  };
  const reportDir = () => latestReport || fs.readdirSync(output)
    .filter((name) => name.startsWith(`EXECUTIVE_REPORT_${date}_`))
    .map((name) => path.join(output, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const read = (name = 'TEMPLATE') => fs.readFileSync(path.join(reportDir(), `EXECUTIVE_${name}_${date}.md`), 'utf8');
  return { dir, config, configPath, output, save, run, read, reportDir };
}

function passed(result) {
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

for (const [sheet, idField] of Object.entries({
  Portfolio: 'Work Item ID', Actions: 'Action ID', Decisions: 'Decision ID',
  Evidence: 'Evidence ID', Risks: 'Risk ID', 'VR Workforce': 'Assignment ID'
})) {
  test(`rejects conflicting and identical duplicate ${sheet} IDs before writing either report`, (context) => {
    const f = fixture(context);
    const file = path.join(f.dir, 'synthetic-register.json');
    const register = JSON.parse(fs.readFileSync(file, 'utf8'));
    const original = register.sheets[sheet][0];
    for (const duplicate of [
      { ...original, Status: 'PASS', Disposition: 'PASS' },
      { ...original },
      { ...original, [idField]: ` ${original[idField]} `, Status: 'Closed' }
    ]) {
      register.sheets[sheet] = [original, duplicate];
      fs.writeFileSync(file, JSON.stringify(register));
      const result = f.run();
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(`Duplicate controlling ID in ${sheet}: ${idField}`), result.stderr);
      assert.ok(!fs.existsSync(f.output), 'neither report should be written');
    }
  });

  test(`distinguishes missing ${sheet} sheet from a present empty sheet in both reports`, (context) => {
    const f = fixture(context);
    const file = path.join(f.dir, 'synthetic-register.json');
    const register = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete register.sheets[sheet];
    fs.writeFileSync(file, JSON.stringify(register));
    passed(f.run(['--skip-pre-escalation', '--skip-ledger'], wrapper));
    const missing = `UNVERIFIED - ${sheet} sheet is absent`;
    assert.ok(f.read().includes(missing));
    assert.ok(f.read('PACKET').includes(missing));
    assert.doesNotMatch(f.read(), /No matching register records/);
    if (sheet === 'Actions') {
      assert.match(f.read(), /Register cross-check: UNVERIFIED - Actions sheet is absent/);
      assert.doesNotMatch(f.read(), /Register cross-check: no matching row/);
    }
    register.sheets[sheet] = [];
    fs.writeFileSync(file, JSON.stringify(register));
    passed(f.run());
    assert.ok(!f.read().includes(missing));
    assert.ok(!f.read('PACKET').includes(missing));
    assert.match(f.read(), /No matching register records/);
  });
}

test('duplicate controlling Portfolio rows are rejected even with a matching decision control', (context) => {
  const f = fixture(context);
  f.config.controls = [{
    disposition: 'DEMO-001',
    register: { sheet: 'Decisions', fields: ['Decision / Direction'], pattern: 'Retain synthetic hold' },
    requiredValue: 'HOLD', message: 'Synthetic control must inspect unambiguous rows'
  }];
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file, 'utf8'));
  register.sheets.Portfolio.push({ ...register.sheets.Portfolio[0], Status: 'PASS' });
  fs.writeFileSync(file, JSON.stringify(register));
  assert.match(f.run().stderr, /Duplicate controlling ID in Portfolio/);
  assert.ok(!fs.existsSync(f.output));
});

test('checks referencing an absent configured sheet are explicitly unverified', (context) => {
  const f = fixture(context);
  f.config.checks = [{
    register: { sheet: 'Synthetic approvals', fields: ['Status'], pattern: 'HOLD' },
    source: { source: 'review', pattern: 'DEMO-001 remains HOLD' },
    message: 'Synthetic approval discrepancy'
  }];
  passed(f.run());
  for (const report of [f.read(), f.read('PACKET')]) {
    assert.match(report, /UNVERIFIED - Synthetic approvals sheet is absent/);
    assert.doesNotMatch(report, /CONFLICT - Synthetic approval discrepancy/);
  }
});

test('generates both external reports using only synthetic inputs and passes the existing gate', (context) => {
  const f = fixture(context);
  passed(f.run(['--skip-pre-escalation', '--skip-ledger'], wrapper));
  const full = f.read();
  const packet = f.read('PACKET');
  assert.match(full, /DEMO-001: Register-recorded: HOLD/);
  assert.match(full, /Runtime verdict: Source-reported: PENDING/);
  assert.match(full, /Fixture coordinator/);
  assert.match(full, /Independent review pending/);
  assert.match(full, /SAMPLE-001/);
  assert.match(full, /example\.invalid/);
  assert.match(full, /CHOICE-001/);
  assert.match(full, /CONCERN-001/);
  assert.match(full, /ROLE-001/);
  assert.match(full, /date passed 1 days ago; recorded status unchanged/);
  assert.match(full, /SHA-256 [a-f0-9]{64}/);
  assert.match(full, /no matching row; this is not a register assignment/);
  assert.match(full, /Preparation is source-reported complete; acceptance remains open/);
  assert.match(full, /\(0 days old|0 days old/);
  assert.match(full, /\(.*source-reported, not independently verified/);
  assert.match(full, /\(.*synthetic|Synthetic review/);
  assert.match(full, /\]\(\.\/EXECUTIVE_PACKET_2031-02-03\.md\)/);
  for (const flag of ['staging', 'commit', 'runtime', 'external_contact']) {
    assert.match(packet, new RegExp(`${flag}_authority: false`));
  }
  assert.doesNotMatch(full + packet, /\{\{[^}]+\}\}/);
  assert.ok(!full.includes(f.dir), 'local source/register paths must not be emitted as provenance');
  assert.equal(fs.statSync(path.join(f.reportDir(), `EXECUTIVE_TEMPLATE_${date}.md`)).mode & 0o777, 0o600);
});

test('requires explicit configuration and output without discovering private defaults', (context) => {
  const f = fixture(context);
  const missing = spawnSync(process.execPath, [path.join(root, generator)], { encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Explicit --config/);
  f.save();
  const noOutput = spawnSync(process.execPath, [path.join(root, generator), `--config=${f.configPath}`], { encoding: 'utf8' });
  assert.notEqual(noOutput.status, 0);
  assert.match(noOutput.stderr, /outputDir/);
  assert.ok(!fs.existsSync(f.output));
});

test('uses explicit source dates, never source filenames or mtimes, and labels old rows', (context) => {
  const f = fixture(context);
  f.config.sources.review.date = '2031-01-01';
  const result = f.run();
  passed(result);
  assert.match(f.read(), /STALE - last source-reported: HOLD/);
  assert.match(f.read(), /configured summary withheld/);
  assert.doesNotMatch(f.read(), /Preparation is source-reported complete/);
  const register = JSON.parse(fs.readFileSync(path.join(f.dir, 'synthetic-register.json')));
  register.sheets.Portfolio[0]['Last Updated'] = '2031-01-01';
  fs.writeFileSync(path.join(f.dir, 'synthetic-register.json'), JSON.stringify(register));
  passed(f.run());
  assert.match(f.read(), /row 2031-01-01; STALE \(33 days\)/);
});

test('missing latest sources do not cause older assertions to be substituted', (context) => {
  const f = fixture(context);
  delete f.config.register;
  f.config.sources.newer = { path: 'absent.md', label: 'Missing synthetic source', date: '2031-02-04' };
  f.config.dispositionSources.push('newer');
  passed(f.run());
  assert.match(f.read(), /UNVERIFIED - no explicit assertion in latest dated source set/);
  assert.match(f.read(), /MISSING/);
  assert.doesNotMatch(f.read('PACKET'), /DEMO-001: Source-reported: HOLD/);
});

test('future source dates are unverified and summaries withheld', (context) => {
  const f = fixture(context);
  f.config.sources.review.date = '2031-02-04';
  delete f.config.register;
  passed(f.run());
  assert.match(f.read(), /UNVERIFIED - future-dated: HOLD/);
  assert.match(f.read(), /configured summary withheld/);
});

test('flags same-date narrative conflicts and register/narrative disagreement', (context) => {
  const f = fixture(context);
  fs.writeFileSync(path.join(f.dir, 'other.md'), 'DEMO-001 remains PASS.');
  f.config.sources.other = { path: 'other.md', date, label: 'Contradictory synthetic review' };
  f.config.dispositionSources.push('other');
  passed(f.run());
  assert.match(f.read(), /CONFLICT - register\/narrative disagree/);
  assert.match(f.read(), /CONFLICT - HOLD vs PASS/);
});

test('missing controlling register row cannot be replaced by a narrative assertion', (context) => {
  const f = fixture(context);
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file));
  register.sheets.Portfolio = [];
  fs.writeFileSync(file, JSON.stringify(register));
  passed(f.run());
  assert.match(f.read(), /UNVERIFIED - no Portfolio row/);
});

test('source checks resolve only from fresh configured evidence and never close actions', (context) => {
  const f = fixture(context);
  f.config.checks = [{
    register: { sheet: 'Actions', fields: ['Action'], pattern: 'acceptance criteria' },
    source: { source: 'review', pattern: 'DEMO-001 remains HOLD' },
    resolution: { source: 'review', pattern: 'Not yet present' },
    message: 'Synthetic acceptance discrepancy'
  }];
  passed(f.run());
  assert.match(f.read(), /CONFLICT - Synthetic acceptance discrepancy/);
  f.config.checks[0].resolution.pattern = 'Preparation reported complete';
  passed(f.run());
  assert.doesNotMatch(f.read(), /CONFLICT - Synthetic acceptance discrepancy/);
  assert.match(f.read(), /In Progress/);
  f.config.sources.review.date = '2031-01-01';
  passed(f.run());
  assert.match(f.read(), /configured summary withheld/);
});

test('decision controls detect a conflicting register change even without narrative support', (context) => {
  const f = fixture(context);
  f.config.controls = [{
    disposition: 'DEMO-001',
    register: { sheet: 'Decisions', fields: ['Decision / Direction'], pattern: 'Retain synthetic hold' },
    requiredValue: 'PASS',
    message: 'Synthetic controlling decision mismatch'
  }];
  passed(f.run());
  assert.match(f.read(), /CONFLICT - Synthetic controlling decision mismatch/);
});

test('a more specific register interpretation cannot hide a changed controlling row status', (context) => {
  const f = fixture(context);
  f.config.dispositions[0].registerPatterns = [{
    status: 'HOLD', field: 'Executive Disposition', pattern: 'Retain hold', value: 'HOLD'
  }];
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file));
  register.sheets.Portfolio[0]['Executive Disposition'] = 'Retain hold';
  register.sheets.Portfolio[0].Status = 'PASS';
  fs.writeFileSync(file, JSON.stringify(register));
  passed(f.run());
  assert.match(f.read('PACKET'), /DEMO-001: CONFLICT - register\/narrative disagree/);
});

test('follow-up cross-check renders recorded owner and status without claiming access completion', (context) => {
  const f = fixture(context);
  f.config.followups[0].register.pattern = 'acceptance criteria';
  passed(f.run());
  assert.ok(f.read().includes(String.raw`TASK\-001: In Progress, owner Fixture coordinator`));
  assert.match(f.read(), /No access changes were tested/);
});

test('invalid dates, source references, regexes, and register shapes fail before writing', (context) => {
  const f = fixture(context);
  assert.notEqual(f.run(['--date=2031-02-30']).status, 0);
  f.config.sections.queue = 'unknown';
  assert.notEqual(f.run().status, 0);
  f.config.sections.queue = 'review';
  f.config.dispositions[0].patterns[0].pattern = '[';
  assert.notEqual(f.run().status, 0);
  f.config.dispositions[0].patterns[0].pattern = 'HOLD';
  fs.writeFileSync(path.join(f.dir, 'synthetic-register.json'), '{"sheets":{"Portfolio":{}}}');
  assert.notEqual(f.run().status, 0);
  assert.ok(!fs.existsSync(f.output));
});

test('explicitly empty options and invalid controls are errors, not silent defaults', (context) => {
  const f = fixture(context);
  assert.match(f.run(['--register=']).stderr, /register must be a nonempty string/);
  assert.match(f.run(['--date=']).stderr, /Invalid date/);
  assert.match(f.run(['--output-dir=']).stderr, /must be a nonempty string/);
  f.config.controls = [{
    disposition: 'DEMO-001', message: 'Synthetic invalid control',
    register: { sheet: 'Decisions', fields: ['Disposition'], pattern: 'will not match' }
  }];
  assert.match(f.run().stderr, /Required value must be a nonempty string/);
  assert.ok(!fs.existsSync(f.output));
});

test('both templates must validate before either report is written', (context) => {
  const f = fixture(context);
  const checkout = path.join(f.dir, 'synthetic-checkout');
  fs.mkdirSync(path.join(checkout, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(checkout, 'docs/governance'), { recursive: true });
  fs.copyFileSync(path.join(root, generator), path.join(checkout, generator));
  fs.copyFileSync(path.join(root, 'docs/governance/EXECUTIVE_TEMPLATE_CANONICAL.md'),
    path.join(checkout, 'docs/governance/EXECUTIVE_TEMPLATE_CANONICAL.md'));
  passed(spawnSync('git', ['init', '--quiet', checkout], { encoding: 'utf8' }));
  const result = spawnSync(process.execPath, [
    path.join(checkout, generator), `--config=${f.configPath}`, `--date=${date}`, `--output-dir=${f.output}`
  ], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Cannot read template/);
  assert.ok(!fs.existsSync(f.output));
});

test('external output cannot target this worktree directly or through symlinks', (context) => {
  const f = fixture(context);
  assert.match(f.run([`--output-dir=${path.join(root, 'private-output')}`]).stderr, /outside every registered/);
  fs.symlinkSync(root, path.join(f.dir, 'repository-link'), 'dir');
  assert.match(f.run([`--output-dir=${path.join(f.dir, 'repository-link/nested/output')}`]).stderr, /outside every registered/);
  assert.ok(!fs.existsSync(f.output));
});

test('external output cannot target a different repository through nonexistent subdirectories', (context) => {
  const f = fixture(context);
  const other = path.join(f.dir, 'other-repository');
  fs.mkdirSync(other);
  passed(spawnSync('git', ['init', '--quiet', other], { encoding: 'utf8' }));
  assert.match(f.run([`--output-dir=${path.join(other, 'not-created/reports')}`]).stderr, /inside another repository/);
});

test('external output rejects bare Git repositories and repository metadata', (context) => {
  const f = fixture(context);
  const bare = path.join(f.dir, 'bare.git');
  const normal = path.join(f.dir, 'normal');
  passed(spawnSync('git', ['init', '--quiet', '--bare', bare], { encoding: 'utf8' }));
  passed(spawnSync('git', ['init', '--quiet', normal], { encoding: 'utf8' }));
  for (const dir of [path.join(bare, 'private'), path.join(normal, '.git', 'private')]) {
    const result = f.run([`--output-dir=${dir}`]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /inside another repository/);
    assert.ok(!fs.existsSync(dir));
  }
});

test('pre-existing report file symlinks are not followed or modified', (context) => {
  const f = fixture(context);
  fs.mkdirSync(f.output);
  const target = path.join(f.dir, 'do-not-change.txt');
  fs.writeFileSync(target, 'unchanged');
  fs.symlinkSync(target, path.join(f.output, `EXECUTIVE_TEMPLATE_${date}.md`));
  passed(f.run());
  assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
  assert.ok(!fs.existsSync(path.join(f.output, `EXECUTIVE_PACKET_${date}.md`)));
});

test('dangling report symlinks are not followed or created', (context) => {
  const f = fixture(context);
  fs.mkdirSync(f.output);
  const target = path.join(f.dir, 'not-created.txt');
  fs.symlinkSync(target, path.join(f.output, `EXECUTIVE_TEMPLATE_${date}.md`));
  passed(f.run());
  assert.ok(!fs.existsSync(target));
});

test('template-looking input text is preserved literally, not evaluated as a placeholder', (context) => {
  const f = fixture(context);
  fs.appendFileSync(path.join(f.dir, 'synthetic-review.md'), '\nLiteral {{SOURCE_NOTE}} and $& are source text.\n');
  passed(f.run());
  assert.match(f.read(), /Literal \{\{SOURCE_NOTE\}\} and \$& are source text/);
});

test('reporting wrapper rejects repository-writing escalation and ledger steps', (context) => {
  const f = fixture(context);
  assert.match(f.run([], wrapper).stderr, /side effects are disabled/);
  assert.ok(!fs.existsSync(f.output));
});

function dateWorkbook(file, { serial = '47882', date1904 = '0', format = 'builtin', text = false,
  header = 'Work Item ID', formula = false, formulaColumn = 0, cached = false,
  empty = false, duplicate = false, duplicateHeader = '', missingId = false,
  emptyFormulaCache = false, longCell = 0 } = {}) {
  const build = spawnSync('python3', ['-c', `
import json, sys, zipfile
from xml.sax.saxutils import escape, quoteattr
data = json.loads(sys.stdin.read())
ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('xl/workbook.xml', '<workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904='+quoteattr(data['date1904'])+'/><sheets><sheet name="Portfolio" sheetId="1" r:id="r1"/></sheets></workbook>')
    z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="styles" Target="styles.xml"/></Relationships>')
    fmt = data['format']
    numfmt = '14' if fmt == 'builtin' else '0' if fmt == 'general' else '164'
    custom = '<numFmts count="1"><numFmt numFmtId="164" formatCode='+quoteattr(fmt)+'/></numFmts>' if numfmt == '164' else ''
    z.writestr('xl/styles.xml', '<styleSheet xmlns="'+ns+'">'+custom+'<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="'+numfmt+'"/></cellXfs></styleSheet>')
    headers = [data['header'], 'Status', 'Last Updated', 'Deadline / Review Date', 'Next Action']
    values = ['DEMO-001', 'HOLD', '2031-02-03', '2031-02-03', '47882']
    if data['missingId']:
        values[0] = ''
    if data['longCell']:
        values[4] = 'x' * data['longCell'] + ' END-LONG-CELL'
    if data['duplicateHeader']:
        headers.append(data['duplicateHeader'])
        values.append('conflicting value')
    rows = []
    for r, row in enumerate([headers, values, values] if data['duplicate'] else [headers, values], 1):
        cells = []
        for c, value in enumerate(row):
            ref = chr(65+c)+str(r)
            if r == 2 and c == 4 and data['emptyFormulaCache']:
                cells.append('<c r="'+ref+'" t="str"><f>IF(1, "", "x")</f><v/></c>')
            elif r == 2 and c == data['formulaColumn'] and data['formula']:
                cells.append('<c r="'+ref+'" t="str"><f>"'+escape(value)+'"</f>'+('<v>'+escape(value)+'</v>' if data['cached'] else '')+'</c>')
            elif r == 2 and c in (2, 3) and not data['text']:
                cells.append('<c r="'+ref+'" s="1"><v>'+escape(data['serial'])+'</v></c>')
            else:
                cells.append('<c r="'+ref+'" t="inlineStr"><is><t>'+escape(value)+'</t></is></c>')
        rows.append('<row>'+''.join(cells)+'</row>')
    z.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="'+ns+'"><sheetData>'+('' if data['empty'] else ''.join(rows))+'</sheetData></worksheet>')
`, file], {
    encoding: 'utf8',
    input: JSON.stringify({ serial, date1904, format, text, header, formula, formulaColumn,
      cached, empty, duplicate, duplicateHeader, missingId, emptyFormulaCache, longCell })
  });
  passed(build);
}

test('preserves long cells and combined backslash/pipe escapes without truncating qualifications', (context) => {
  const f = fixture(context);
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file, 'utf8'));
  const text = `${'a'.repeat(3998)}\\|${'b'.repeat(500)} <!-- END-QUALIFICATION --> &`;
  register.sheets.Portfolio[0]['Next Action'] = text;
  fs.writeFileSync(file, JSON.stringify(register));
  passed(f.run());
  assert.ok(f.read().includes(text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/\\/g, '\\\\').replace(/\|/g, '\\|')));
  assert.doesNotMatch(f.read(), /<!-- END-QUALIFICATION -->/);
});

test('normalizes CR, LF and CRLF without allowing cells to create Markdown rows', (context) => {
  const f = fixture(context);
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file, 'utf8'));
  register.sheets.Portfolio[0]['Next Action'] = 'start\rforged\nnext\r\nend\\|';
  fs.writeFileSync(file, JSON.stringify(register));
  passed(f.run());
  assert.ok(f.read().includes('start<br>forged<br>next<br>end\\\\\\|'));
  assert.ok(!f.read().includes('\r'));
});

test('reports an empty register status as UNVERIFIED even with a narrative assertion', (context) => {
  const f = fixture(context);
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file, 'utf8'));
  register.sheets.Portfolio[0].Status = '';
  fs.writeFileSync(file, JSON.stringify(register));
  passed(f.run());
  for (const report of [f.read(), f.read('PACKET')]) {
    assert.match(report, /DEMO-001: UNVERIFIED - register status missing/);
    assert.doesNotMatch(report, /DEMO-001: CONFLICT - register\/narrative disagree/);
  }
});

test('normalizes IDs consistently in disposition, control and predicate matching', (context) => {
  const f = fixture(context);
  const file = path.join(f.dir, 'synthetic-register.json');
  const register = JSON.parse(fs.readFileSync(file, 'utf8'));
  register.sheets.Portfolio[0]['Work Item ID'] = ' DEMO-001 ';
  register.sheets.Decisions[0]['Decision ID'] = ' CHOICE-001 ';
  fs.writeFileSync(file, JSON.stringify(register));
  f.config.controls = [{
    disposition: 'DEMO-001', register: { sheet: 'Decisions', fields: ['Disposition'],
      pattern: 'HOLD', idField: 'Decision ID', id: ' CHOICE-001 ' },
    requiredValue: 'HOLD', message: 'Unexpected control mismatch'
  }];
  f.config.checks = [{
    register: { sheet: 'Portfolio', fields: ['Status'], pattern: 'HOLD',
      idField: 'Work Item ID', id: 'DEMO-001' },
    source: { source: 'review', pattern: 'DEMO-001 remains HOLD' },
    message: 'Normalized predicate matched'
  }];
  passed(f.run());
  assert.match(f.read(), /DEMO-001: Register-recorded: HOLD/);
  assert.match(f.read(), /CONFLICT - Normalized predicate matched/);
  assert.doesNotMatch(f.read(), /CONFLICT - Unexpected control mismatch/);
});

for (const [label, options, expected] of [
  ['padded ID header', { header: ' Work Item ID ' }, 'record'],
  ['unrecognized populated header', { header: 'Work Item Identifier' }, 'error'],
  ['uncached formula', { formula: true }, 'error'],
  ['uncached status formula', { formula: true, formulaColumn: 1 }, 'error'],
  ['uncached date formula', { formula: true, formulaColumn: 2 }, 'error'],
  ['cached formula', { formula: true, cached: true }, 'record'],
  ['genuinely empty sheet', { empty: true }, 'empty']
]) {
  test(`review regression XLSX schema and formula: ${label}`, (context) => {
    const f = fixture(context);
    const xlsx = path.join(f.dir, 'review.xlsx');
    dateWorkbook(xlsx, options);
    f.config.register = xlsx;
    const result = f.run();
    if (expected === 'error') {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, options.formula ? /formula.*cached/i : /unrecognized.*header/i);
      assert.ok(!fs.existsSync(f.output));
    } else {
      passed(result);
      if (expected === 'record') assert.match(f.read(), /DEMO-001: Register-recorded: HOLD/);
      else assert.match(f.read(), /No matching register records/);
    }
  });
}

test('padded XLSX headers do not bypass duplicate-ID rejection', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'duplicates.xlsx');
  dateWorkbook(xlsx, { header: ' Work Item ID ', duplicate: true });
  f.config.register = xlsx;
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Duplicate controlling ID in Portfolio/);
  assert.ok(!fs.existsSync(f.output));
});

test('rejects populated XLSX and JSON rows lacking the controlling ID', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'missing-id.xlsx');
  dateWorkbook(xlsx, { missingId: true });
  f.config.register = xlsx;
  let result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing controlling ID in Portfolio: Work Item ID/);
  assert.ok(!fs.existsSync(f.output));
  const file = path.join(f.dir, 'synthetic-register.json');
  f.config.register = file;
  const original = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [sheet, id] of Object.entries({
    Portfolio: 'Work Item ID', Actions: 'Action ID', Decisions: 'Decision ID',
    Evidence: 'Evidence ID', Risks: 'Risk ID', 'VR Workforce': 'Assignment ID'
  })) {
    const register = structuredClone(original);
    register.sheets[sheet][0][id] = ' ';
    fs.writeFileSync(file, JSON.stringify(register));
    result = f.run();
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(`Missing controlling ID in ${sheet}: ${id}`), result.stderr);
    assert.ok(!fs.existsSync(f.output));
  }
});

test('accepts a present empty string formula cache in an optional field', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'empty-cache.xlsx');
  dateWorkbook(xlsx, { emptyFormulaCache: true });
  f.config.register = xlsx;
  passed(f.run());
  assert.match(f.read(), /DEMO-001: Register-recorded: HOLD/);
});

test('preserves an XLSX parsed result exceeding the former 8 MiB limit', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'large.xlsx');
  dateWorkbook(xlsx, { longCell: 9 * 1024 * 1024 });
  f.config.register = xlsx;
  passed(f.run());
  assert.ok(f.read().includes(' END-LONG-CELL'));
});

test('XLSX intermediate stays outside the worktree even when TMPDIR points inside it', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'temp-boundary.xlsx');
  dateWorkbook(xlsx);
  f.config.register = xlsx;
  f.save();
  const preload = path.join(f.dir, 'temp-boundary.cjs');
  fs.writeFileSync(preload, `
const fs = require('node:fs');
const original = fs.mkdtempSync;
fs.mkdtempSync = function(prefix, ...args) {
  if (prefix.includes('.executive-register-') && !prefix.startsWith(${JSON.stringify(f.dir + path.sep)})) {
    throw new Error('Register temporary directory was outside the validated output ancestor');
  }
  return original.call(this, prefix, ...args);
};
`);
  const result = spawnSync(process.execPath, [
    path.join(root, generator), `--config=${f.configPath}`, `--date=${date}`, `--output-dir=${f.output}`
  ], { cwd: f.dir, encoding: 'utf8', env: { ...process.env, TMPDIR: root, NODE_OPTIONS: `--require=${preload}` } });
  passed(result);
  assert.ok(!fs.readdirSync(root).some((name) => name.startsWith('.executive-register-')));
  assert.ok(!fs.readdirSync(f.dir).some((name) => name.startsWith('.executive-register-')));
});

test('standalone XLSX reader hashes the same bytes via file and stdin', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'reader.xlsx');
  dateWorkbook(xlsx);
  const bytes = fs.readFileSync(xlsx);
  const expectedHash = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const fileResult = spawnSync('python3', [path.join(root, 'scripts/read-executive-register.py'), xlsx],
    { encoding: 'utf8' });
  const stdinResult = spawnSync('python3', [path.join(root, 'scripts/read-executive-register.py'), '-'],
    { encoding: 'utf8', input: bytes });
  passed(fileResult);
  passed(stdinResult);
  const fileData = JSON.parse(fileResult.stdout);
  const stdinData = JSON.parse(stdinResult.stdout);
  assert.equal(fileData.source.sha256, expectedHash);
  assert.equal(stdinData.source.sha256, expectedHash);
  assert.deepEqual(stdinData.sheets, fileData.sheets);
  assert.equal(stdinData.sheets.Portfolio[0]['Last Updated'], date);
});

test('wrapper pins its resolved observation date across UTC midnight', (context) => {
  const f = fixture(context);
  const preload = path.join(f.dir, 'clock.cjs');
  fs.writeFileSync(preload, `
const RealDate = Date;
global.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [process.argv[1].endsWith('run-governance-flow.js')
      ? '2031-02-03T23:59:59Z' : '2031-02-04T00:00:00Z']));
  }
};
`);
  const result = spawnSync(process.execPath, [path.join(root, wrapper),
    `--config=${f.configPath}`, `--output-dir=${f.output}`,
    '--skip-pre-escalation', '--skip-ledger'], {
    cwd: f.dir, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: `--require=${preload}` }
  });
  passed(result);
  assert.match(f.read(), /2031-02-03/);
  assert.ok(!fs.existsSync(path.join(f.output, 'EXECUTIVE_PACKET_2031-02-04.md')));
});

for (const format of ['json', 'xlsx']) {
  test(`hashes and parses a single captured ${format} snapshot despite input replacement`, (context) => {
    const f = fixture(context);
    const file = path.join(f.dir, `snapshot.${format}`);
    const replacement = path.join(f.dir, `replacement.${format}`);
    if (format === 'json') {
      fs.copyFileSync(path.join(f.dir, 'synthetic-register.json'), file);
      const changed = JSON.parse(fs.readFileSync(file, 'utf8'));
      changed.sheets.Portfolio[0].Status = 'REPLACED';
      fs.writeFileSync(replacement, JSON.stringify(changed));
    } else {
      dateWorkbook(file);
      dateWorkbook(replacement, { serial: '47883' });
    }
    const originalHash = require('node:crypto').createHash('sha256')
      .update(fs.readFileSync(file)).digest('hex');
    f.config.register = file;
    f.save();
    const preload = path.join(f.dir, 'replace-input.cjs');
    fs.writeFileSync(preload, `
const fs = require('node:fs');
const read = fs.readFileSync;
const open = fs.openSync;
let registerDescriptor;
let changed = false;
fs.openSync = function(target, ...args) {
  const descriptor = open.call(this, target, ...args);
  if (target === ${JSON.stringify(file)}) registerDescriptor = descriptor;
  return descriptor;
};
fs.readFileSync = function(target, ...args) {
  const bytes = read.call(this, target, ...args);
  const isRegister = typeof target === 'number' ? target === registerDescriptor : target === ${JSON.stringify(file)};
  if (!changed && isRegister) {
    changed = true;
    fs.copyFileSync(${JSON.stringify(replacement)}, ${JSON.stringify(file)});
  }
  return bytes;
};
`);
    const result = spawnSync(process.execPath, [path.join(root, generator),
      `--config=${f.configPath}`, `--date=${date}`, `--output-dir=${f.output}`], {
      cwd: f.dir, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: `--require=${preload}` }
    });
    passed(result);
    assert.notEqual(require('node:crypto').createHash('sha256')
      .update(fs.readFileSync(file)).digest('hex'), originalHash, 'replacement must actually occur');
    assert.ok(f.read().includes(`SHA-256 ${originalHash}`));
    assert.match(f.read(), /DEMO-001: Register-recorded: HOLD/);
    assert.doesNotMatch(f.read(), /REPLACED|2031-02-04/);
  });
}

for (const [label, options] of [
  ['1900 built-in', {}],
  ['1904 built-in', { serial: '46420', date1904: '1' }],
  ['1904 boolean/custom', { serial: '46420', date1904: 'true', format: 'yyyy-mm-dd' }],
  ['1900 custom with literals', { format: '[Red][$-409]yyyy" year "mm\\-dd' }],
  ['ISO text', { text: true }],
  ['1904 fractional date', { serial: '46420.5', date1904: '1' }],
  ['fractional date', { serial: '47882.5', format: 'yyyy-mm-dd hh:mm:ss' }]
]) {
  test(`native XLSX date reporting preserves freshness and deadlines: ${label}`, (context) => {
    const f = fixture(context);
    const xlsx = path.join(f.dir, 'dates.xlsx');
    dateWorkbook(xlsx, options);
    f.config.register = xlsx;
    passed(f.run(['--skip-pre-escalation', '--skip-ledger'], wrapper));
    for (const report of [f.read(), f.read('PACKET')]) {
      assert.match(report, /2031-02-03; 0 days old/);
      assert.doesNotMatch(report, /UNVERIFIED - date missing\/invalid/);
    }
    assert.match(f.read(), /2031-02-03(?:T12:00:00)?; date is today/);
    assert.match(f.read(), /47882/, 'ordinary text numbers remain unchanged');
    if (options.serial === '47882.5') assert.match(f.read(), /2031-02-03T12:00:00/);
  });
}

for (const [label, options, expected] of [
  ['before leap bug', { serial: '59' }, '1900-02-28'],
  ['after leap bug', { serial: '61' }, '1900-03-01'],
  ['1904 epoch', { serial: '0', date1904: '1' }, '1904-01-01'],
  ['1900 first day', { serial: '1' }, '1900-01-01'],
  ['1904 real leap day', { serial: '60', date1904: '1' }, '1904-03-01'],
  ['1900 zero', { serial: '0' }, '1899-12-31'],
  ['last supported day', { serial: '2958465' }, '9999-12-31'],
  ['1904 last supported day', { serial: '2957003', date1904: '1' }, '9999-12-31'],
  ['general numeric', { format: 'general' }, '47882'],
  ['quoted date tokens', { format: '0 "days"' }, '47882'],
  ['escaped date tokens', { format: '0 \\d' }, '47882'],
  ['elapsed time', { serial: '47882.5', format: '[h]:mm:ss' }, '47882.5'],
  ['clock time', { serial: '0.5', format: 'hh:mm:ss' }, '0.5']
]) {
  test(`XLSX reader date boundary and numeric preservation: ${label}`, (context) => {
    const f = fixture(context);
    const xlsx = path.join(f.dir, 'dates.xlsx');
    dateWorkbook(xlsx, options);
    const result = spawnSync('python3', [path.join(root, 'scripts/read-executive-register.py'), xlsx], { encoding: 'utf8' });
    passed(result);
    assert.equal(JSON.parse(result.stdout).sheets.Portfolio[0]['Last Updated'], expected);
  });
}

for (const serial of ['60', '60.5', '-1', 'NaN', 'Infinity', '999999999']) {
  test(`invalid native Excel date ${serial} rejects generation before output`, (context) => {
    const f = fixture(context);
    const xlsx = path.join(f.dir, 'dates.xlsx');
    dateWorkbook(xlsx, { serial });
    f.config.register = xlsx;
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid Excel date/);
    assert.ok(!fs.existsSync(f.output));
  });
}

test('reads synthetic XLSX rows with the standard-library reader and validates the generated packet', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'synthetic.xlsx');
  const build = spawnSync('python3', ['-c', `
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Portfolio" sheetId="1" r:id="r1"/></sheets></workbook>')
    z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>')
    rows = [['Work Item ID','Status','Last Updated'],['DEMO-001','HOLD','2031-02-03']]
    data = ''.join('<row>' + ''.join('<c r="%s%d" t="inlineStr"><is><t>%s</t></is></c>' % (chr(65+c),r+1,v) for c,v in enumerate(row)) + '</row>' for r,row in enumerate(rows))
    z.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+data+'</sheetData></worksheet>')
`, xlsx], { encoding: 'utf8' });
  passed(build);
  f.config.register = xlsx;
  passed(f.run(['--skip-pre-escalation', '--skip-ledger'], wrapper));
  assert.match(f.read('PACKET'), /Register-recorded: HOLD/);
  assert.ok(f.read('PACKET').includes(String.raw`synthetic\.xlsx`));
});

test('sprint plan file is read and focus line appears in NEXT_ACTIONS', (context) => {
  const f = fixture(context);
  const sprintFile = path.join(f.dir, 'sprint.md');
  fs.writeFileSync(sprintFile, '**Proposed first focus:** PR #47 — Sanitize reconciliation candidate\n');
  passed(f.run(['--skip-pre-escalation', '--skip-ledger', `--sprint-plan=${sprintFile}`], wrapper));
  assert.match(f.read(), /Daily PR sprint focus \(user-supplied, unverified\): PR #47/);
});

test('missing sprint plan marks focus as UNVERIFIED in NEXT_ACTIONS', (context) => {
  const f = fixture(context);
  passed(f.run(['--skip-pre-escalation', '--skip-ledger'], wrapper));
  assert.match(f.read(), /Daily PR sprint focus: UNVERIFIED/);
  const missingFile = path.join(f.dir, 'missing-sprint.md');
  const result = f.run([`--sprint-plan=${missingFile}`]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Cannot read sprint plan/);
  const empty = f.run(['--sprint-plan=']);
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /sprint-plan must be a nonempty string/);
});

test('rejects normalized duplicate disposition IDs and normalizes control references', (context) => {
  const f = fixture(context);
  f.config.controls = [{
    disposition: ' DEMO-001 ', register: { sheet: 'Decisions', fields: ['Disposition'], pattern: 'HOLD' },
    requiredValue: 'HOLD', message: 'Unexpected control mismatch'
  }];
  passed(f.run());
  fs.rmSync(f.output, { recursive: true });
  f.config.dispositions.push({ ...f.config.dispositions[0], id: ' DEMO-001 ' });
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Duplicate disposition id: DEMO-001/);
  assert.ok(!fs.existsSync(f.output));
});

test('wrapper pins configured output when configuration changes between processes', (context) => {
  const f = fixture(context);
  const other = path.join(f.dir, 'changed-output');
  f.config.outputDir = f.output;
  f.save();
  const preload = path.join(f.dir, 'replace-config.cjs');
  fs.writeFileSync(preload, `
const fs = require('node:fs');
const read = fs.readFileSync;
let changed = false;
fs.readFileSync = function(target, ...args) {
  const data = read.call(this, target, ...args);
  if (!changed && process.argv[1].endsWith('run-governance-flow.js') && target === ${JSON.stringify(f.configPath)}) {
    changed = true;
    const config = JSON.parse(data);
    config.outputDir = ${JSON.stringify(other)};
    fs.writeFileSync(target, JSON.stringify(config));
  }
  return data;
};
`);
  const result = spawnSync(process.execPath, [path.join(root, wrapper),
    `--config=${f.configPath}`, `--date=${date}`, '--skip-pre-escalation', '--skip-ledger'], {
    cwd: f.dir, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: `--require=${preload}` }
  });
  passed(result);
  assert.equal(JSON.parse(fs.readFileSync(f.configPath)).outputDir, other);
  assert.ok(fs.existsSync(path.join(f.reportDir(), `EXECUTIVE_PACKET_${date}.md`)));
  assert.ok(!fs.existsSync(other));
});

test('escapes sprint focus and fallback filename as single-line Markdown text', (context) => {
  const f = fixture(context);
  const sprint = path.join(f.dir, 'sprint.md');
  fs.writeFileSync(sprint, '**Proposed first focus:** <!-- hide --> [link](https://example.invalid) \r# forged\u2028next\n');
  passed(f.run([`--sprint-plan=${sprint}`]));
  const report = f.read();
  assert.ok(report.includes(String.raw`&lt;\!\-\- hide \-\-&gt; \[link\]\(https://example\.invalid\)`));
  assert.doesNotMatch(report, /<!-- hide -->|[\r\u2028]/);
  assert.match(report, /### Supporting evidence/);
  const fallback = path.join(f.dir, '<!--.md');
  fs.writeFileSync(fallback, 'No focus line');
  passed(f.run([`--sprint-plan=${fallback}`]));
  assert.doesNotMatch(f.read(), /<!--/);
});

test('rejects duplicate normalized XLSX ID and status headers before writing', (context) => {
  const f = fixture(context);
  const xlsx = path.join(f.dir, 'duplicate-headers.xlsx');
  f.config.register = xlsx;
  for (const duplicateHeader of [' Work Item ID ', ' Status ']) {
    dateWorkbook(xlsx, { duplicateHeader });
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Duplicate normalized worksheet headers/);
    assert.ok(!fs.existsSync(f.output));
  }
});

test('escapes register text in narrative status, follow-up, and provenance', (context) => {
    const f = fixture(context);
    const file = path.join(f.dir, '<!--register-->.json');
    const register = JSON.parse(fs.readFileSync(path.join(f.dir, 'synthetic-register.json')));
    register.sheets.Portfolio[0].Status = 'HOLD\n\n<!--hide-->';
    register.sheets.Actions[0].Owner = '<!--owner-->';
    register.sheets.Actions[0].Status = 'Open\n<!--status-->';
    f.config.followups[0].register.pattern = 'acceptance criteria';
    fs.writeFileSync(file, JSON.stringify(register));
    f.config.register = file;
    f.config.dispositions[0].patterns = [];
    passed(f.run());
    for (const report of [f.read(), f.read('PACKET')]) {
      assert.doesNotMatch(report, /<!--(?:hide|owner|status|register)-->/);
      assert.match(report, /&lt;/);
    }
});

test('completed and done rows do not appear in active tables', (context) => {
    const f = fixture(context);
    const file = path.join(f.dir, 'synthetic-register.json');
    const register = JSON.parse(fs.readFileSync(file));
    register.sheets.Actions.push(
      { 'Action ID': 'FINISHED-1', Status: 'Completed', Action: 'Finished action' },
      { 'Action ID': 'FINISHED-2', Status: 'Done', Action: 'Done action' },
      { 'Action ID': 'OPEN-1', Status: 'In Progress', Action: 'Open action' }
    );
    fs.writeFileSync(file, JSON.stringify(register));
    passed(f.run());
    assert.doesNotMatch(f.read(), /FINISHED-1|FINISHED-2/);
    assert.match(f.read(), /OPEN-1/);
});

test('concurrent wrappers publish isolated complete report pairs and gate their own packet', async (context) => {
  const f = fixture(context);
  const configs = ['first', 'second'].map((label) => {
    const config = structuredClone(f.config);
    config.sources.review.label = `Synthetic ${label} snapshot`;
    const file = path.join(f.dir, `${label}.json`);
    fs.writeFileSync(file, JSON.stringify(config));
    return file;
  });
  const launch = (config) => new Promise((resolve, reject) => {
    const child = require('node:child_process').spawn(process.execPath, [
      path.join(root, wrapper), `--config=${config}`, `--date=${date}`, `--output-dir=${f.output}`,
      '--skip-pre-escalation', '--skip-ledger'
    ], { cwd: f.dir, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  const results = await Promise.all(configs.map(launch));
  const directories = results.map((result, index) => {
    passed(result);
    const dir = result.stdout.match(/^Generated report directory: (.+)$/m)?.[1];
    assert.ok(dir);
    assert.ok(result.stdout.includes(`packet: ${path.join(dir, `EXECUTIVE_PACKET_${date}.md`)}`));
    const label = index ? 'second' : 'first';
    for (const name of ['PACKET', 'TEMPLATE']) {
      const report = fs.readFileSync(path.join(dir, `EXECUTIVE_${name}_${date}.md`), 'utf8');
      assert.ok(report.includes(`Synthetic ${label} snapshot`));
      assert.ok(!report.includes(`Synthetic ${index ? 'first' : 'second'} snapshot`));
    }
    return dir;
  });
  assert.notEqual(directories[0], directories[1]);
  assert.equal(fs.readdirSync(f.output).filter((name) => name.startsWith('.executive-report-staging-')).length, 0);
});
