'use strict';

// Shared HRM seed: HR, recruiter, managers of two departments, staff and an interviewer.
// withFacilities loads HrFacilitiesSeed.gs, so HR_Facilities gets the real 411 facilities.
const HRM_USERS = [
  { login: 'admin@x', name: 'Адмін Системи', dept: 'IT', role: 'Адмін' },
  { login: 'hr@x', name: 'HR Олена', dept: 'HR', role: 'Співробітник', hrAccess: true },
  { login: 'rec@x', name: 'Рекрутер Ігор', dept: 'HR', role: 'Співробітник', recruiterAccess: true },
  { login: 'mgr@x', name: 'Керівник Продажів', dept: 'Sales', role: 'Керівник' },
  { login: 'mgr2@x', name: 'Керівник ІТ', dept: 'IT', role: 'Керівник' },
  { login: 'ann@x', name: 'Анна Продажі', dept: 'Sales', role: 'Співробітник' },
  { login: 'bob@x', name: 'Боб Інтервʼюер', dept: 'IT', role: 'Співробітник' },
];

function hrmSeed(extra = {}) {
  return Object.assign({ users: HRM_USERS, withFacilities: true }, extra);
}

module.exports = { HRM_USERS, hrmSeed };
