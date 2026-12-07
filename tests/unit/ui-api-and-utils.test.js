'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createUiSandbox } = require('../helpers/ui-sandbox');

describe('UI api-and-utils: _argsToParams, _validUsers, _matchUserQuery, h(), e()', () => {
  it('_argsToParams maps positional GAS arguments to named parameter objects', () => {
    const u = createUiSandbox();
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('loginUser', ['ann', 'secret']))),
      { login: 'ann', password: 'secret' }
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('updateTaskStatus', ['T-1', 'Очікує', 'ann', '', 'Чекаємо']))),
      { taskId: 'T-1', status: 'Очікує', caller: 'ann', revComment: '', waitReason: 'Чекаємо' }
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('updateUser', ['old', { login: 'new' }, 'admin']))),
      { oldLogin: 'old', data: { login: 'new' }, caller: 'admin' }
    );
  });

  it('_validUsers filters out header and service rows', () => {
    const u = createUiSandbox();
    u.run(`rawUsers = [
      ['login', 'name', 'dept', 'role'],
      ['h', 'Name', 'Dept', 'Role'],
      ['tasktracker_bot', 'Bot', '', ''],
      ['🎯', 'Header', '', ''],
      ['ann', 'Анна', 'Sales', 'Співробітник'],
      ['bob', 'Боб', 'IT', 'Керівник', '', '', '', '', 'деактивований']
    ];`);
    const valid = JSON.parse(JSON.stringify(u.api._validUsers()));
    assert.deepEqual(valid.map(r => r[0]), ['ann', 'bob']);
    const active = JSON.parse(JSON.stringify(u.api._activeUsers()));
    assert.deepEqual(active.map(r => r[0]), ['ann']);
  });

  it('_matchUserQuery matches multi-token queries across name and login', () => {
    const u = createUiSandbox();
    assert.equal(u.api._matchUserQuery('Анна Іванова', 'ann_sales', ''), true);
    assert.equal(u.api._matchUserQuery('Анна Іванова', 'ann_sales', 'анна sales'), true);
    assert.equal(u.api._matchUserQuery('Анна Іванова', 'ann_sales', 'анна it'), false);
  });

  it('h() escapes HTML and e() escapes single quotes & backslashes', () => {
    const u = createUiSandbox();
    assert.equal(u.api.h('<script>"&"</script>'), '&lt;script&gt;&quot;&amp;&quot;&lt;/script&gt;');
    assert.equal(u.api.e("O'Reilly\\test"), "O\\'Reilly\\\\test");
  });
});
