'use strict';

const studentModel = require('../models/studentModel');
const { parseId, validatePayload } = require('../utils/validation');
const { studentSchema } = require('../config/apiSchemas');

async function getStudents(req, res) {
  const { group, search } = req.query;
  if (group !== undefined && typeof group !== 'string') {
    return res.status(400).json({ error: 'Group must be a string' });
  }
  if (typeof group === 'string' && group.length > 30) {
    return res.status(400).json({ error: 'Group must not exceed 30 characters' });
  }
  if (search !== undefined && typeof search !== 'string') {
    return res.status(400).json({ error: 'Search must be a string' });
  }
  if (typeof search === 'string' && search.length > 100) {
    return res.status(400).json({ error: 'Search must not exceed 100 characters' });
  }

  const students = await studentModel.getAll({ group: group?.trim() || undefined, search: search?.trim() });
  return res.status(200).json({ count: students.length, data: students });
}

async function getStudentById(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Student ID must be a positive integer' });
  }

  const student = await studentModel.getById(id);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  return res.status(200).json({ data: student });
}

async function createStudent(req, res) {
  const validationError = validatePayload(req.body, studentSchema, {
    requireAll: true,
  });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const student = await studentModel.create(req.body);
  return res.status(201).location(`/api/v1/students/${student.id}`).json({ data: student });
}

async function updateStudent(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Student ID must be a positive integer' });
  }

  const validationError = validatePayload(req.body, studentSchema, {
    requireAll: true,
  });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const student = await studentModel.update(id, req.body);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  return res.status(200).json({ data: student });
}

async function patchStudent(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Student ID must be a positive integer' });
  }

  const validationError = validatePayload(req.body, studentSchema);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const student = await studentModel.update(id, req.body);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  return res.status(200).json({ data: student });
}

async function deleteStudent(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Student ID must be a positive integer' });
  }

  if (!await studentModel.remove(id)) {
    return res.status(404).json({ error: 'Student not found' });
  }

  return res.status(204).send();
}

module.exports = {
  getStudents,
  getStudentById,
  createStudent,
  updateStudent,
  patchStudent,
  deleteStudent,
};
