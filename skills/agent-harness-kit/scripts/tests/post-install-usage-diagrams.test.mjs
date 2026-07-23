import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
const repositoryRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const specPath = join(repositoryRoot, 'docs/specs/23_document_post_install_usage_diagrams.md');
const rootReadmePath = join(repositoryRoot, 'README.md');
const skillPath = join(packageRoot, 'SKILL.md');
const packageReadmePath = join(packageRoot, 'README.md');
const lifecycleHeading = '## Cómo usar el harness después de instalarlo';
const quickGuideHeading = '### Guía rápida';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function extractNormativeFragment(spec, sectionHeading) {
  const sectionStart = spec.indexOf(sectionHeading);
  assert.notEqual(sectionStart, -1, `missing spec section: ${sectionHeading}`);
  const match = spec.slice(sectionStart).match(/````markdown\n([\s\S]*?)\n````/u);
  assert.ok(match, `missing normative Markdown block after: ${sectionHeading}`);
  return match[1];
}

function extractDocumentFragment(document, heading) {
  const pattern = new RegExp(`^${escapeRegExp(heading)}\\n\\n\u0060\u0060\u0060text\\n[\\s\\S]*?\\n\u0060\u0060\u0060`, 'mu');
  const matches = [...document.matchAll(new RegExp(pattern.source, 'gmu'))];
  assert.equal(matches.length, 1, `expected exactly one literal block for: ${heading}`);
  return matches[0][0];
}

function assertLiteralMatch(actual, expected) {
  assert.equal(actual, expected);
}

function assertBalancedFences(source, path) {
  const fences = source.match(/^```[^`]*$/gmu) ?? [];
  assert.equal(fences.length % 2, 0, `${path} has unbalanced fenced code blocks`);
}

async function assertLocalLinksResolve(source, path) {
  for (const match of source.matchAll(/\[[^\]]+\]\(([^)]+)\)/gu)) {
    const destination = match[1].split('#', 1)[0];
    if (!destination || /^[a-z][a-z0-9+.-]*:/iu.test(destination)) continue;
    await assert.doesNotReject(access(resolve(dirname(path), decodeURIComponent(destination))));
  }
}

async function collectFiles(root, prefix = '') {
  const files = [];
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  for (const entry of entries) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await collectFiles(root, relativePath));
    if (entry.isFile()) files.push(relativePath);
  }
  return files;
}

test('approved lifecycle and quick-guide fragments match the feature spec literally', async () => {
  const [spec, rootReadme, skill] = await Promise.all([
    readFile(specPath, 'utf8'),
    readFile(rootReadmePath, 'utf8'),
    readFile(skillPath, 'utf8'),
  ]);

  assertLiteralMatch(
    extractDocumentFragment(rootReadme, lifecycleHeading),
    extractNormativeFragment(spec, '## Normative Diagram 1: Root README Lifecycle Diagram'),
  );
  assertLiteralMatch(
    extractDocumentFragment(skill, quickGuideHeading),
    extractNormativeFragment(spec, '## Normative Diagram 2: External Actor Quick Guide'),
  );
});

test('literal comparison rejects a one-character quick-guide mutation', async () => {
  const spec = await readFile(specPath, 'utf8');
  const approved = extractNormativeFragment(spec, '## Normative Diagram 2: External Actor Quick Guide');
  const changed = approved.replace('→ Usa leader', '→ Usa Leader');

  assert.notEqual(changed, approved);
  assert.throws(() => assertLiteralMatch(changed, approved), assert.AssertionError);
});

test('SKILL response rule covers eligible results, exclusions, reload precedence, and final handoff', async () => {
  const skill = await readFile(skillPath, 'utf8');

  assert.match(skill, /initial `install-harness --mode apply`/u);
  assert.match(skill, /`status` is `complete`/u);
  assert.match(skill, /`status` is `partial` and `authorized_partial` is `true`/u);
  assert.match(skill, /after `--mode dry-run`, blocked[\s\S]*`status: failed`[\s\S]*unauthorized partial[\s\S]*update, repair,[\s\S]*validation-only/iu);
  assert.match(skill, /When `reload_required` is `true`, first tell the user to quit and restart[\s\S]*After that instruction, reproduce this block\s+exactly/iu);
  assert.match(skill, /Then explicitly hand off and stop[\s\S]*Do not invoke, impersonate, or substitute/iu);
});

test('package README states the same post-install trigger and external-maintenance boundary', async () => {
  const readme = await readFile(packageReadmePath, 'utf8');

  assert.match(readme, /`SKILL\.md` owns the mandatory literal quick-guide response template/u);
  assert.match(readme, /`status: complete`[\s\S]*`status: partial` only when `authorized_partial: true`/u);
  assert.match(readme, /not success guidance for dry-run, blocked[\s\S]*`status: failed`[\s\S]*unauthorized partial, update, repair, or validation-only/iu);
  assert.match(readme, /When `reload_required: true`[\s\S]*before the exact guide/u);
  assert.match(readme, /hands off and stops without invoking, impersonating,[\s\S]*installed named agent/u);
});

test('changed Markdown has balanced fences, valid SKILL frontmatter, and resolvable local links', async () => {
  const paths = [rootReadmePath, skillPath, packageReadmePath];
  for (const path of paths) {
    const source = await readFile(path, 'utf8');
    assertBalancedFences(source, path);
    await assertLocalLinksResolve(source, path);
  }

  const skill = await readFile(skillPath, 'utf8');
  const frontmatter = skill.match(/^---\n([\s\S]*?)\n---\n/u);
  assert.ok(frontmatter, 'SKILL.md must have closed leading frontmatter');
  assert.match(frontmatter[1], /^name: agent-harness-kit$/mu);
  assert.match(frontmatter[1], /^description: \S.+$/mu);
});

test('diagrams are absent from target templates and plan-install has no target README action', async () => {
  const templateRoot = join(packageRoot, 'templates');
  const templateFiles = await collectFiles(templateRoot);
  assert.equal(templateFiles.some((path) => /(^|\/)README\.md(?:\.tmpl)?$/u.test(path)), false);

  for (const relativePath of templateFiles) {
    const source = await readFile(join(templateRoot, relativePath), 'utf8');
    assert.equal(source.includes(lifecycleHeading), false);
    assert.equal(source.includes(quickGuideHeading), false);
  }

  const planner = await readFile(join(packageRoot, 'scripts/plan-install.mjs'), 'utf8');
  assert.doesNotMatch(planner, /['"`]README\.md['"`]/u);
});
