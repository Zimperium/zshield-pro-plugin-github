const test = require('node:test');
const assert = require('node:assert/strict');

const { resolveGroupSelection, resolveTeamId } = require('../src/lib/resolution');

test('resolveTeamId returns the matching team id', () => {
  const id = resolveTeamId(
    [
      { id: '1', name: 'Apps' },
      { id: '2', name: 'Platform' }
    ],
    'Platform'
  );

  assert.equal(id, '2');
});

test('resolveGroupSelection prefers team-scoped groups then global groups', () => {
  const groups = [
    { id: 'global-1', name: 'Default Group' },
    { id: 'team-1', name: 'Default Group', team: { id: 'apps' } }
  ];

  const teamScoped = resolveGroupSelection(groups, 'Default Group', 'apps');
  assert.deepEqual(teamScoped, { id: 'team-1', scope: 'team' });

  const globalScoped = resolveGroupSelection(groups, 'Default Group', 'other');
  assert.deepEqual(globalScoped, { id: 'global-1', scope: 'global' });
});

test('resolution functions reject missing and ambiguous entries', () => {
  assert.throws(() => resolveTeamId([], 'Apps'), /Team "Apps" not found/);

  assert.throws(
    () =>
      resolveGroupSelection(
        [
          { id: '1', name: 'Default Group', team: { id: 'apps' } },
          { id: '2', name: 'Default Group', team: { id: 'apps' } }
        ],
        'Default Group',
        'apps'
      ),
    /ambiguous/
  );
});
