'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createUiSandbox } = require('../helpers/ui-sandbox');

describe('UI filters: _taskMatchesDeadline, _execTaskMatches, _taskMatchesExecFilter, execFilter state & a11y', () => {
  it('_taskMatchesDeadline handles all modes with fixed todayIsoLocal()', () => {
    const u = createUiSandbox();
    u.run('todayIsoLocal = function(){ return "2026-12-07"; };');

    const past = { deadline: '2026-12-05', status: 'В роботі' };
    const today = { deadline: '2026-12-07', status: 'В роботі' };
    const in5 = { deadline: '2026-12-12', status: 'Нова' };
    const inMonth = { deadline: '2026-12-28', status: 'Нова' };
    const nextMonth = { deadline: '2027-01-05', status: 'Нова' };
    const none = { deadline: '', status: 'Нова' };

    assert.equal(u.api._taskMatchesDeadline(past, ''), true);
    assert.equal(u.api._taskMatchesDeadline(none, ''), true);

    assert.equal(u.api._taskMatchesDeadline(past, 'overdue'), true);
    assert.equal(u.api._taskMatchesDeadline({ deadline: '2026-12-05', status: 'Виконано' }, 'overdue'), false);

    assert.equal(u.api._taskMatchesDeadline(today, 'today'), true);
    assert.equal(u.api._taskMatchesDeadline(past, 'today'), false);

    assert.equal(u.api._taskMatchesDeadline(today, '7'), true);
    assert.equal(u.api._taskMatchesDeadline(in5, '7'), true);
    assert.equal(u.api._taskMatchesDeadline(past, '7'), false);
    assert.equal(u.api._taskMatchesDeadline(inMonth, '7'), false);

    assert.equal(u.api._taskMatchesDeadline(inMonth, 'month'), true);
    assert.equal(u.api._taskMatchesDeadline(nextMonth, 'month'), false);

    assert.equal(u.api._taskMatchesDeadline(none, 'none'), true);
    assert.equal(u.api._taskMatchesDeadline(today, 'none'), false);
  });

  it('_execTaskMatches combines status, deadline, priority, and search query (AND)', () => {
    const u = createUiSandbox();
    u.run('todayIsoLocal = function(){ return "2026-12-07"; };');

    const t = { id: 'T-42', title: 'Підготувати звіт', status: 'В роботі', priority: 'Високий', deadline: '2026-12-07' };
    assert.equal(u.api._execTaskMatches(t, { status: 'В роботі', deadline: 'today', priority: 'Високий', query: 'звіт' }), true);
    assert.equal(u.api._execTaskMatches(t, { status: 'В роботі', deadline: 'today', priority: 'Високий', query: 't-42' }), true);
    assert.equal(u.api._execTaskMatches(t, { status: 'Нова', deadline: 'today', priority: 'Високий', query: 'звіт' }), false);
    assert.equal(u.api._execTaskMatches(t, { status: 'В роботі', deadline: 'none', priority: 'Високий', query: 'звіт' }), false);
    assert.equal(u.api._execTaskMatches(t, { status: 'В роботі', deadline: 'today', priority: 'Низький', query: 'звіт' }), false);
    assert.equal(u.api._execTaskMatches({ id: 'id', title: 'title' }, {}), false);
  });

  it('_taskMatchesExecFilter matches primary executor or coExec, empty filter passes all', () => {
    const u = createUiSandbox();
    const task = { executors: ['ann'], coExecs: ['bob', 'kate'] };
    assert.equal(u.api._taskMatchesExecFilter(task, ''), true);
    assert.equal(u.api._taskMatchesExecFilter(task, 'ann'), true);
    assert.equal(u.api._taskMatchesExecFilter(task, 'bob'), true);
    assert.equal(u.api._taskMatchesExecFilter(task, 'kate'), true);
    assert.equal(u.api._taskMatchesExecFilter(task, 'other'), false);
  });

  it('_execFilterOptions, selectExecFilter, and _syncExecSelection manage independent mine/all state & aria-pressed', () => {
    const u = createUiSandbox();
    ['exSr', 'exDL', 'exPR', 'exList', 'exEmpty', 'mnFE', 'mnFETxt', 'mnFEDrop', 'mnFEL2', 'alFE', 'alFETxt', 'alFEDrop', 'alFEL2'].forEach(id => u.setElement(id));

    u.run(`
      rawUsers = [
        ['ann', 'Анна', 'Sales', 'Співробітник', '', '', '', '', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', '', '', '', '', '']
      ];
      mineTasks = [
        { id: 'T-1', title: 'A', executors: ['ann'], coExecs: [] }
      ];
      allTasks = [
        { id: 'T-2', title: 'B', executors: ['bob'], coExecs: ['ann'] }
      ];
      execFilter = { mine: '', all: '' };
      _execFilterCfg.mine.render = function(){};
      _execFilterCfg.all.render = function(){};
    `);

    const mineOpts = JSON.parse(JSON.stringify(u.api._execFilterOptions('mine')));
    const allOpts = JSON.parse(JSON.stringify(u.api._execFilterOptions('all')));
    assert.deepEqual(mineOpts.map(o => o.login), ['ann']);
    assert.deepEqual(allOpts.map(o => o.login), ['ann', 'bob']);

    // Build DOM options for mine & all and test independent selection + aria-pressed
    u.api.buildExecFilter('mine');
    u.api.buildExecFilter('all');

    u.api.selectExecFilter('mine', 'ann');
    assert.equal(u.api._execFilterLogin('mine'), 'ann');
    assert.equal(u.api._execFilterLogin('all'), '');

    const mineList = u.elements.mnFEL2;
    mineList.children.filter(c => c.classList && c.classList.contains('exi')).forEach(btn => {
      assert.equal(btn.getAttribute('aria-pressed'), btn.classList.contains('on') ? 'true' : 'false');
    });
    const annBtn = mineList.children.find(c => c.getAttribute && c.getAttribute('data-login') === 'ann');
    assert.equal(annBtn.classList.contains('on'), true);
    assert.equal(annBtn.getAttribute('aria-pressed'), 'true');

    // Reset via empty login ("Всі виконавці")
    u.api.selectExecFilter('mine', '');
    assert.equal(u.api._execFilterLogin('mine'), '');
    const noneBtn = mineList.children.find(c => c.getAttribute && c.getAttribute('data-none') === '1');
    assert.equal(noneBtn.classList.contains('on'), true);
    assert.equal(noneBtn.getAttribute('aria-pressed'), 'true');
  });
});
