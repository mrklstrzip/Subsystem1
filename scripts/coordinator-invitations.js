/* Capstone Coordinator - PM Invitations page.
   - the table comes from CoordinatorApi/invitations
   - the "Add multiple users" pop-up sends CoordinatorApi/invite (the server e-mails each student a sign-up link)
   - the server validates everything again; this file only gives faster feedback. */
(function () {
    'use strict';

    var API = '/CapstoneCoordinator/CoordinatorApi/';
    var LOGIN_URL = '/Auth/Login/login';
    var EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
    var MAX = 30;

    function $(id) { return document.getElementById(id); }

    var body = $('invBody');
    if (!body) return;

    var STATUS_TEXT = { pending: 'Pending', accepted: 'Signed up', expired: 'Expired', failed: 'Not sent', revoked: 'Cancelled' };

    var rows = [];
    var invitationPage = 1;
    var invitationPageSize = 8;
    var emails = [];          // addresses typed so far (lowercase, no duplicates)
    var taken = {};           // addresses that already have an account (cannot be invited)
    var sending = false;
    var toastTimer = null;

    /* ---------- server ---------- */
    function call(action, payload) {
        var opts = {
            method: payload === undefined ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        };
        if (payload !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(payload);
        }
        return fetch(API + action, opts).then(function (r) { return r.json(); }).then(function (res) {
            if (res && res.unauthorized) {
                try { localStorage.removeItem('loggedInUser'); } catch (e) { }
                window.location.href = LOGIN_URL;
                return new Promise(function () { });
            }
            return res;
        });
    }

    function toast(text) {
        var t = $('invToast');
        t.textContent = text;
        t.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.hidden = true; }, 3500);
    }

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    /* ---------- table ---------- */
    function draw() {
        var q = $('invSearch').value.trim().toLowerCase();
        var st = $('invStatus').value;
        var list = rows.filter(function (r) {
            return (!st || r.status === st) && (!q || r.email.toLowerCase().indexOf(q) !== -1);
        });
        var totalPages = Math.max(1, Math.ceil(list.length / invitationPageSize));
        invitationPage = Math.min(invitationPage, totalPages);
        var pageStart = (invitationPage - 1) * invitationPageSize;
        var pageItems = list.slice(pageStart, pageStart + invitationPageSize);

        body.textContent = '';
        if (!list.length) {
            var tr = el('tr', 'empty-row');
            var td = el('td', null, rows.length ? 'No invitations match your search.' : 'No invitations yet. Use "Invite Project Managers" to add students.');
            td.colSpan = 5;
            tr.appendChild(td);
            body.appendChild(tr);
        }

        pageItems.forEach(function (r) {
            var tr = el('tr');

            var tdMail = el('td');
            tdMail.appendChild(el('div', 'inv-email', r.email));
            if (r.error) tdMail.appendChild(el('span', 'inv-note', r.error));
            tr.appendChild(tdMail);

            var tdSt = el('td');
            tdSt.appendChild(el('span', 'inv-status inv-status--' + r.status, STATUS_TEXT[r.status] || r.status));
            tr.appendChild(tdSt);

            tr.appendChild(el('td', 'date-cell', r.sentAt));
            tr.appendChild(el('td', 'date-cell', r.status === 'accepted' || r.status === 'revoked' ? '-' : r.expiresAt));

            var tdAct = el('td');
            if (r.canAct) {
                var box = el('div', 'inv-row-actions');
                var again = el('button', 'inv-link', r.status === 'failed' ? 'Retry' : 'Resend');
                again.type = 'button';
                again.addEventListener('click', function () { act('resendInvite', r, again); });
                var cancel = el('button', 'inv-link inv-link--danger', 'Cancel');
                cancel.type = 'button';
                cancel.addEventListener('click', function () {
                    if (window.confirm('Cancel the invitation for ' + r.email + '? Their link will stop working.')) act('revokeInvite', r, cancel);
                });
                box.appendChild(again);
                box.appendChild(cancel);
                tdAct.appendChild(box);
            } else {
                tdAct.textContent = '-';
            }
            tr.appendChild(tdAct);
            body.appendChild(tr);
        });

        var summary = $('invPaginationSummary');
        var controls = $('invPaginationControls');
        if (summary) summary.textContent = 'Showing ' + (list.length ? pageStart + 1 : 0) + '-' + Math.min(pageStart + invitationPageSize, list.length) + ' of ' + list.length + ' invitations';
        if (controls) {
            controls.textContent = '';
            function addPageButton(label, target, active, disabled) {
                var button = el('button', 'schedule-page-link' + (active ? ' active' : ''), label);
                button.type = 'button';
                button.disabled = disabled;
                if (active) button.setAttribute('aria-current', 'page');
                button.addEventListener('click', function () { invitationPage = target; draw(); });
                controls.appendChild(button);
            }
            if (invitationPage > 1) addPageButton('Previous', invitationPage - 1, false, false);
            for (var pageNumber = Math.max(1, invitationPage - 2); pageNumber <= Math.min(totalPages, invitationPage + 2); pageNumber++) {
                addPageButton(String(pageNumber), pageNumber, pageNumber === invitationPage, false);
            }
            if (invitationPage < totalPages) addPageButton('Next', invitationPage + 1, false, false);
        }
    }

    function load() {
        return call('invitations').then(function (res) {
            if (!res || !res.success) {
                body.textContent = '';
                var tr = el('tr', 'empty-row'), td = el('td', null, (res && res.message) || 'Could not load the invitations.');
                td.colSpan = 5;
                tr.appendChild(td);
                body.appendChild(tr);
                return;
            }
            rows = res.invitations || [];
            draw();
        }).catch(function () {
            body.textContent = '';
            var tr = el('tr', 'empty-row'), td = el('td', null, 'Could not reach the server.');
            td.colSpan = 5;
            tr.appendChild(td);
            body.appendChild(tr);
        });
    }

    function act(action, row, btn) {
        btn.disabled = true;
        call(action, { id: row.id }).then(function (res) {
            var failed = res && res.success === false;
            var cancelled = action === 'revokeInvite';
            if (window.Notice) {
                if (failed) {
                    Notice.error(cancelled ? 'Could not cancel' : 'Could not resend', (res && res.message) || 'Something went wrong. Please try again.');
                } else {
                    Notice.success(cancelled ? 'Invitation cancelled' : 'Invitation resent',
                        (res && res.message) || (cancelled ? 'The invitation for ' + row.email + ' was cancelled.' : 'The invitation was resent to ' + row.email + '.'));
                }
            } else {
                toast((res && res.message) || 'Done.');
            }
            return load();
        }).catch(function () {
            toast('Could not reach the server.');
            btn.disabled = false;
        });
    }

    $('invSearch').addEventListener('input', function () { invitationPage = 1; draw(); });
    $('invStatus').addEventListener('change', function () { invitationPage = 1; draw(); });

    /* ---------- pop-up: chips ---------- */
    var overlay = $('invModal');
    var input = $('invEmailInput');
    var chips = $('invChips');
    var box = $('invChipBox');
    var errorBox = $('invError');
    var submit = $('invSubmit');

    function showError(text) {
        errorBox.textContent = text || '';
        errorBox.hidden = !text;
        box.classList.toggle('is-invalid', !!text);
    }

    function drawChips() {
        chips.textContent = '';
        emails.forEach(function (mail, i) {
            var hasAccount = !!taken[mail];
            var chip = el('span', 'inv-chip' + (EMAIL.test(mail) && !hasAccount ? '' : ' is-bad'));
            chip.title = !EMAIL.test(mail) ? 'This is not a valid email address.'
                : (hasAccount ? 'This email already has an account, so it cannot be invited.' : mail);
            chip.appendChild(el('span', null, mail));
            var x = el('button', null, '×');
            x.type = 'button';
            x.setAttribute('aria-label', 'Remove ' + mail);
            x.addEventListener('click', function (e) {
                e.stopPropagation();
                emails.splice(i, 1);
                drawChips();
                input.focus();
            });
            chip.appendChild(x);
            chips.appendChild(chip);
        });
        input.placeholder = emails.length ? '' : 'Add email addresses';
    }

    // takes whatever is in the box (one address, or many separated by comma / space / semicolon / new line)
    function takeInput() {
        var parts = input.value.split(/[,;\s]+/);
        var added = false;
        parts.forEach(function (p) {
            var mail = p.trim().toLowerCase();
            if (mail && emails.indexOf(mail) === -1) { emails.push(mail); added = true; }
        });
        input.value = '';
        if (added) { drawChips(); showError(''); }
        return checkTaken();
    }

    // Asks the server which of the new valid addresses already have an account and marks them.
    function checkTaken() {
        var ask = emails.filter(function (m) { return EMAIL.test(m) && taken[m] === undefined; });
        if (!ask.length) return Promise.resolve();
        ask.forEach(function (m) { taken[m] = false; });   // avoid asking twice while waiting
        return call('checkEmails', { emails: ask }).then(function (res) {
            if (!res || !res.success) { ask.forEach(function (m) { delete taken[m]; }); return; }
            (res.taken || []).forEach(function (m) { taken[String(m).toLowerCase()] = true; });
            drawChips();
        }).catch(function () { ask.forEach(function (m) { delete taken[m]; }); });
    }

    input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            takeInput().then(function () { submit.click(); });
        } else if (e.key === ',' || e.key === ';' || e.key === ' ') {
            if (input.value.trim() !== '') e.preventDefault();
            takeInput();
        } else if (e.key === 'Backspace' && input.value === '' && emails.length) {
            emails.pop();
            drawChips();
        }
    });
    input.addEventListener('paste', function () { setTimeout(takeInput, 0); });
    input.addEventListener('blur', takeInput);
    box.addEventListener('click', function () { input.focus(); });

    /* ---------- pop-up: open / close ---------- */
    function open() {
        emails = [];
        taken = {};
        drawChips();
        input.value = '';
        showError('');
        $('invStepForm').hidden = false;
        $('invStepDone').hidden = true;
        submit.disabled = false;
        submit.textContent = 'Send invitations';
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        setTimeout(function () { input.focus(); }, 30);
    }

    function close() {
        if (sending) return;
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    $('invOpen').addEventListener('click', open);
    $('invCancel').addEventListener('click', close);
    $('invDone').addEventListener('click', function () { close(); load(); });
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && overlay.classList.contains('open')) close();
    });

    /* ---------- pop-up: send ---------- */
    function showResults(res) {
        var list = $('invResults');
        list.textContent = '';
        (res.results || []).forEach(function (r) {
            // Accept both camelCase API fields and the PascalCase shape returned
            // by older builds of ASP.NET's JavaScriptSerializer.
            var resultStatus = r.status || r.Status || 'skipped';
            var resultEmail = r.email || r.Email || '(email unavailable)';
            var resultMessage = r.message || r.Message || 'No reason was provided by the server.';
            var cls = resultStatus === 'sent' || resultStatus === 'resent' ? 'is-ok' : (resultStatus === 'failed' ? 'is-fail' : 'is-skip');
            var icon = cls === 'is-ok' ? 'fa-circle-check' : (cls === 'is-fail' ? 'fa-circle-xmark' : 'fa-circle-minus');
            var li = el('li', cls);
            var ic = el('span', 'inv-r-icon');
            var i = el('i', 'fa-solid ' + icon);
            ic.appendChild(i);
            var text = el('div');
            text.appendChild(el('span', 'inv-r-mail', resultEmail));
            text.appendChild(el('span', 'inv-r-msg', resultMessage));
            li.appendChild(ic);
            li.appendChild(text);
            list.appendChild(li);
        });

        var bits = [];
        if (res.sent) bits.push(res.sent + ' sent');
        if (res.skipped) bits.push(res.skipped + ' skipped');
        if (res.failed) bits.push(res.failed + ' failed');
        $('invDoneTitle').textContent = res.failed ? 'Some invitations were not sent' : (res.sent ? 'Invitations sent' : 'Nothing was sent');
        $('invDoneText').textContent = bits.join(' · ') + '. Students open the link in the email to sign up as Project Manager.';
        $('invStepForm').hidden = true;
        $('invStepDone').hidden = false;
    }

    function notifyResult(res) {
        if (!window.Notice) return;
        var sent = res.sent || 0, failed = res.failed || 0, skipped = res.skipped || 0;
        if (failed) {
            Notice.error('Some invitations were not sent',
                sent + ' sent, ' + failed + ' failed' + (skipped ? ', ' + skipped + ' skipped' : '') + '. See the list for details.');
        } else if (sent) {
            Notice.success(sent === 1 ? 'Invitation sent' : 'Invitations sent',
                sent + ' invitation' + (sent === 1 ? '' : 's') + ' sent successfully' + (skipped ? ' (' + skipped + ' skipped).' : '.'));
        } else {
            Notice.info('Nothing was sent', 'Every address was skipped. See the list for details.');
        }
    }

    submit.addEventListener('click', function () {
        takeInput();
        if (sending) return;

        if (!emails.length) { showError('Add at least one email address.'); input.focus(); return; }
        var bad = emails.filter(function (m) { return !EMAIL.test(m); });
        if (bad.length) { showError('Fix or remove the highlighted address' + (bad.length === 1 ? '' : 'es') + '.'); return; }
        var existing = emails.filter(function (m) { return taken[m]; });
        if (existing.length) {
            showError(existing.length === 1
                ? existing[0] + ' already has an account. Remove it to continue.'
                : existing.length + ' highlighted addresses already have an account. Remove them to continue.');
            return;
        }
        if (emails.length > MAX) { showError('You can invite up to ' + MAX + ' students at a time.'); return; }

        sending = true;
        submit.disabled = true;
        submit.textContent = 'Sending…';
        showError('');

        call('invite', { emails: emails }).then(function (res) {
            sending = false;
            if (res && res.results && res.results.length) { showResults(res); notifyResult(res); load(); return; }
            submit.disabled = false;
            submit.textContent = 'Send invitations';
            showError((res && res.message) || 'Something went wrong. Please try again.');
        }).catch(function () {
            sending = false;
            submit.disabled = false;
            submit.textContent = 'Send invitations';
            showError('Could not reach the server. Please try again.');
        });
    });

    load();
})();
