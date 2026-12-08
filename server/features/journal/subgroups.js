const { fail } = require('../academic/store');

function subgroupValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value === 1 || value === '1') return 1;
  if (value === 2 || value === '2') return 2;
  fail(400, 'Выберите всю группу, подгруппу 1 или подгруппу 2');
}

function subgroupOverlap(first, second) {
  return `(${first}.subgroup IS NULL OR ${second}.subgroup IS NULL OR ${first}.subgroup = ${second}.subgroup)`;
}

function sameGroupAudience(first, second) {
  return first.groupId === second.groupId && (first.subgroup === null || second.subgroup === null || first.subgroup === second.subgroup);
}

module.exports = { subgroupValue, subgroupOverlap, sameGroupAudience };
