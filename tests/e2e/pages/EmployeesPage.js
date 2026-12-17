'use strict';

class EmployeesPage {
  constructor(page) {
    this.page = page;
    this.tab = page.locator('#tab-employees');
    this.addBtn = page.locator('#addEmpBtn');
    this.searchInput = page.locator('#empSr');
    this.clearSearchBtn = page.locator('#empClearSearch');
    this.deptFilter = page.locator('#empFD');
    this.cityFilter = page.locator('#empFC');
    this.tableCard = page.locator('#empTableCard');
    this.list = page.locator('#empList');
    this.emptyState = page.locator('#empEmpty');
    this.resetFiltersBtn = page.locator('#empResetBtn');
    this.countLabel = page.locator('#empCount');

    // View modal
    this.viewModal = page.locator('#mEmpView');
    this.viewBody = page.locator('#empViewBody');
    this.viewFooter = page.locator('#empViewFooter');
    this.viewBackBtn = page.locator('#empBackBtn');
    this.viewEditBtn = page.locator('#empEditBtn');
    this.viewDeleteBtn = page.locator('#empDeleteBtn');
    this.viewHrBlock = page.locator('#empViewBody .emp-hr');

    // Create/Edit modal
    this.formModal = page.locator('#mEmpForm');
    this.formName = page.locator('#efName');
    this.formDept = page.locator('#efDept');
    this.formPos = page.locator('#efPos');
    this.formPhone = page.locator('#efPhone');
    this.formEmail = page.locator('#efEmail');
    this.formCity = page.locator('#efCity');
    this.formSched = page.locator('#efSched');
    this.formMgrText = page.locator('#efMgrText');
    this.formMgr = page.locator('#efMgr');
    this.formTopics = page.locator('#efTopics');
    this.formBirth = page.locator('#efBirth');
    this.formStart = page.locator('#efStart');
    this.formSaveBtn = page.locator('#efSaveBtn');
    this.photoInput = page.locator('#efPhotoInp');
    this.photoPreview = page.locator('#efPhotoPreview');
    this.photoPreviewImg = page.locator('#efPhotoPreview img');
    this.photoRemoveBtn = page.locator('#efPhotoRemoveBtn');

    // Delete modal
    this.deleteModal = page.locator('#mEmpDelete');
    this.deleteSimple = page.locator('#edSimple');
    this.deleteComplex = page.locator('#edComplex');
    this.deleteSubsList = page.locator('#edSubsList');
    this.deleteReassignSelect = page.locator('#edReassignTo');
    this.deleteNewBlock = page.locator('#edNewBlock');
    this.deleteNewName = page.locator('#edNewName');
    this.deleteNewDept = page.locator('#edNewDept');
    this.deleteNewPos = page.locator('#edNewPos');
    this.deleteNewEmail = page.locator('#edNewEmail');
    this.deleteConfirmBtn = page.locator('#edConfirmBtn');
  }

  row(name) {
    return this.list.locator('tr').filter({ hasText: name }).first();
  }

  async openCard(name) {
    await this.row(name).locator('button.emp-link').click();
    await this.viewModal.waitFor({ state: 'visible' });
  }

  async closeCard() {
    await this.viewModal.locator('.mhdr-actions .mcl').click();
    await this.viewModal.waitFor({ state: 'hidden' });
  }

  async openAddForm() {
    await this.addBtn.click();
    await this.formModal.waitFor({ state: 'visible' });
  }

  async fillForm({ name, dept, position, phone, email, city, schedule, managerId, topics, birthDate, startDate }) {
    if (name !== undefined) await this.formName.fill(name);
    if (dept !== undefined) await this.formDept.selectOption(dept);
    if (position !== undefined) await this.formPos.fill(position);
    if (phone !== undefined) await this.formPhone.fill(phone);
    if (email !== undefined) await this.formEmail.fill(email);
    if (city !== undefined) await this.formCity.fill(city);
    if (schedule !== undefined) await this.formSched.fill(schedule);
    if (managerId !== undefined) await this.formMgr.selectOption(managerId);
    if (topics !== undefined) await this.formTopics.fill(topics);
    if (birthDate !== undefined) await this.formBirth.fill(birthDate);
    if (startDate !== undefined) await this.formStart.fill(startDate);
  }

  async submitForm() {
    await this.formSaveBtn.click();
    await this.formModal.waitFor({ state: 'hidden' });
  }

  deleteModeRadio(mode) {
    return this.deleteModal.locator(`input[name="edMode"][value="${mode}"]`);
  }
}

module.exports = { EmployeesPage };
