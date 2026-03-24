function resolveTeamId(teams, name) {
  const team = teams.find((entry) => entry.name === name);
  if (!team) {
    throw new Error(`Team "${name}" not found. Available teams: ${teams.map((entry) => entry.name).join(', ')}`);
  }
  return team.id;
}

function resolveGroupSelection(groups, name, teamId) {
  const matches = groups.filter((group) => group.name === name);
  if (matches.length === 0) {
    throw new Error(`Group "${name}" not found. Visible groups: ${groups.map((group) => group.name).join(', ')}`);
  }

  const teamScoped = matches.filter((group) => group.team && group.team.id === teamId);
  if (teamScoped.length === 1) {
    return {
      id: teamScoped[0].id,
      scope: 'team'
    };
  }
  if (teamScoped.length > 1) {
    throw new Error(`Group "${name}" is ambiguous within team ${teamId}.`);
  }

  const global = matches.filter((group) => !group.team);
  if (global.length === 1) {
    return {
      id: global[0].id,
      scope: 'global'
    };
  }
  if (global.length > 1) {
    throw new Error(`Multiple global groups named "${name}" found.`);
  }

  throw new Error(`Group "${name}" exists but is not accessible for team ${teamId}.`);
}

module.exports = {
  resolveGroupSelection,
  resolveTeamId
};
