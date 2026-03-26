const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const actionManifest = fs.readFileSync(path.join(repoRoot, 'action.yml'), 'utf8');
const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');

function extractInputNames(yaml) {
  const inputBlock = yaml.split('outputs:')[0];
  return [...inputBlock.matchAll(/^ {2}([a-z_]+):$/gm)].map((match) => match[1]);
}

test('README references all action inputs and supported platforms', () => {
  const inputNames = extractInputNames(actionManifest);

  for (const inputName of inputNames) {
    assert.match(readme, new RegExp(`\\b${inputName}\\b`), `README should mention input ${inputName}`);
  }

  assert.match(readme, /\.apk/);
  assert.match(readme, /\.aab/);
  assert.match(readme, /\.xcarchive\.zip/);
});

test('action manifest keeps team_name and group_name required', () => {
  assert.match(actionManifest, /team_name:\n[\s\S]*required: true/);
  assert.match(actionManifest, /group_name:\n[\s\S]*required: true/);
});
