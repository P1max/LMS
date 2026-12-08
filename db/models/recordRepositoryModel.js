'use strict';

const { Op } = require('sequelize');

function createRepository(Model, searchFields, normalize = (data) => data) {
  return {
    getAll({ search, ...filters } = {}) {
      const where = Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value !== undefined && value !== ''),
      );
      if (search) {
        const escapedSearch = search.replace(/[\\%_]/g, '\\$&');
        where[Op.or] = searchFields.map((field) => ({
          [field]: { [Op.iLike]: '%' + escapedSearch + '%' },
        }));
      }
      return Model.findAll({ where, order: [['id', 'ASC']] });
    },

    getById(id) {
      return Model.findByPk(id);
    },

    create(data) {
      return Model.create(normalize(data));
    },

    async update(id, data) {
      const [, rows] = await Model.update(normalize(data), {
        where: { id },
        returning: true,
      });
      return rows[0] ?? null;
    },

    async remove(id) {
      return (await Model.destroy({ where: { id } })) > 0;
    },
  };
}

function trimFields(data) {
  return Object.fromEntries(Object.entries(data).map(([field, value]) => [
    field,
    typeof value === 'string' ? value.trim() : value,
  ]));
}

module.exports = { createRepository, trimFields };
