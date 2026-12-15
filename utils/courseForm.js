'use strict';

const COURSE_CONSTRAINTS = require('../config/courseConstraints.json');

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validateForm(body = {}) {
  const duration = body.durationHours;
  const durationInput = typeof duration === 'number'
    ? String(duration)
    : normalizeText(duration);
  const normalizedDurationInput = durationInput.replace(',', '.');
  const validDurationFormat = /^\d+(?:[.,]\d+)?$/.test(durationInput);
  const status = body.status === undefined ? 'draft' : body.status;
  const data = {
    title: normalizeText(body.title),
    description: normalizeText(body.description),
    teacher: normalizeText(body.teacher),
    durationHours: validDurationFormat ? Number(normalizedDurationInput) : NaN,
    status,
  };
  const textFields = COURSE_CONSTRAINTS.textFields;
  const form = {
    title:
      data.title.length <= textFields.title.maxLength ? data.title : '',
    description:
      data.description.length <= textFields.description.maxLength
        ? data.description
        : '',
    teacher:
      data.teacher.length <= textFields.teacher.maxLength ? data.teacher : '',
    durationHours:
      durationInput.length <= COURSE_CONSTRAINTS.durationHours.maxInputLength
        ? durationInput
        : '',
    status:
      typeof status === 'string' && COURSE_CONSTRAINTS.allowedStatuses.includes(status)
        ? status
        : 'draft',
  };
  const missingField = Object.keys(textFields).find((field) => !data[field]);

  if (missingField) {
    return {
      error: `Поле «${textFields[missingField].label}» обязательно для заполнения`,
      data,
      form,
    };
  }

  for (const [field, constraints] of Object.entries(textFields)) {
    if (data[field].length > constraints.maxLength) {
      return {
        error: `Поле «${constraints.label}» не должно превышать ${constraints.maxLength} символов`,
        data,
        form,
      };
    }
  }

  if (!durationInput) {
    return { error: 'Поле «Продолжительность, часов» обязательно для заполнения', data, form };
  }

  if (durationInput.length > COURSE_CONSTRAINTS.durationHours.maxInputLength) {
    return {
      error: `Продолжительность не должна превышать ${COURSE_CONSTRAINTS.durationHours.maxInputLength} символов`,
      data,
      form,
    };
  }

  if (!validDurationFormat) {
    return {
      error: 'Продолжительность должна содержать только цифры и, при необходимости, десятичный разделитель',
      data,
      form,
    };
  }

  if (
    !Number.isFinite(data.durationHours) ||
    data.durationHours < COURSE_CONSTRAINTS.durationHours.minimum ||
    data.durationHours > COURSE_CONSTRAINTS.durationHours.maximum
  ) {
    return {
      error: `Продолжительность должна быть числом от ${COURSE_CONSTRAINTS.durationHours.minimum} до ${COURSE_CONSTRAINTS.durationHours.maximum} часов`,
      data,
      form,
    };
  }

  if (!COURSE_CONSTRAINTS.allowedStatuses.includes(data.status)) {
    return {
      error: 'Поле «Статус» содержит недопустимое значение',
      data,
      form,
    };
  }

  return { error: null, data, form };
}

module.exports = validateForm;
