/* Admin - connected to MongoDB through /Admin/AdminApi/* (no more localStorage demo data) */
(function () {
    'use strict';

    if (window.AD) return;

    var API = '/Admin/AdminApi/';
    var LOGIN_URL = '/Auth/Login/login';

    var ROLES = {
        'admin': { label: 'Admin', cls: 'adm-rl' },
        'campus-director': { label: 'Campus Director', cls: 'campdirect-rl' },
        'capstone-coordinator': { label: 'Capstone Coordinator', cls: 'capscoor-rl' },
        'panelist': { label: 'Panelist', cls: 'prof-rl' },
        'project-manager': { label: 'Student', cls: 'stud-rl' },
        'adviser': { label: 'Adviser', cls: 'adv-rl' },
        'dean': { label: 'Dean', cls: 'dean-rl' }
    };

    // Hierarchy order used for the users table
    var ROLE_ORDER = ['admin', 'dean', 'capstone-coordinator', 'campus-director', 'panelist', 'adviser', 'project-manager'];


    var DIST = [
        { role: 'dean', label: 'Dean', dotCls: 'dot-dean' },
        { role: 'capstone-coordinator', label: 'Capstone Coordinator', dotCls: 'dot-capstone-coordinator' },
        { role: 'campus-director', label: 'Campus Director', dotCls: 'dot-campus-director' }
    ];


    var SINGLE_ROLES = ['admin', 'campus-director', 'capstone-coordinator', 'dean'];

    // Data loaded from the database (replaced on every refresh)
    var state = { users: [], tags: [], activity: [], dashboard: null };
    var adminPages = {};
    function paginateAdminRows(list, key, signature) {
        var pageSize = 8, page = adminPages[key] || { number: 1, signature: null };
        if (page.signature !== signature) { page.number = 1; page.signature = signature; }
        var pages = Math.max(1, Math.ceil(list.length / pageSize));
        page.number = Math.min(page.number, pages); adminPages[key] = page;
        var start = (page.number - 1) * pageSize, end = Math.min(start + pageSize, list.length);
        var controls = $(key + 'PaginationControls'), summary = $(key + 'PaginationSummary');
        if (summary) summary.textContent = 'Showing ' + (list.length ? start + 1 : 0) + '-' + end + ' of ' + list.length + ' items';
        if (controls) {
            controls.innerHTML = '';
            function add(label, target, active, disabled) {
                var b = document.createElement('button'); b.type = 'button'; b.className = 'schedule-page-link' + (active ? ' active' : '');
                b.textContent = label; b.disabled = disabled; if (active) b.setAttribute('aria-current', 'page');
                b.addEventListener('click', function () { page.number = target; adminPages[key] = page; page.signature = signature; renderAdminPage(key); });
                controls.appendChild(b);
            }
            if (page.number > 1) add('Previous', page.number - 1, false, false);
            for (var n = Math.max(1, page.number - 2); n <= Math.min(pages, page.number + 2); n++) add(String(n), n, n === page.number, false);
            if (page.number < pages) add('Next', page.number + 1, false, false);
        }
        return list.slice(start, end);
    }
    function renderAdminPage(key) {
        if (key === 'users') renderUsers(); else if (key === 'faculty') renderFaculty(); else if (key === 'tags') renderTags();
    }

    /* ---------------------------------------------------------------
       Server calls
       --------------------------------------------------------------- */

    function sessionExpired() {
        try { localStorage.removeItem('loggedInUser'); } catch (e) { }
        window.location.href = LOGIN_URL;
    }

    // GET when body is undefined, otherwise POST (JSON).
    function api(action, body) {
        var opts = {
            method: body === undefined ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        };
        if (body !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }

        return fetch(API + action, opts)
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.unauthorized) {
                    sessionExpired();
                    return new Promise(function () { }); // page is leaving; never resolve
                }
                return res;
            });
    }

    function networkError() {
        alert('Could not reach the server. Please check your connection and try again.');
    }

    function notify(title, message) { if (window.Notice) Notice.success(title, message); }

    function refresh() {
        return api('state').then(function (res) {
            if (!res || !res.success) {
                throw new Error((res && res.message) || 'Could not load data.');
            }
            state = {
                users: res.users || [],
                tags: res.tags || [],
                activity: res.activity || [],
                dashboard: res.dashboard || null
            };
            if (!$('dash-total')) return;
            return api('dashboardState').then(function (dashboardRes) {
                if (!dashboardRes || !dashboardRes.success) throw new Error((dashboardRes && dashboardRes.message) || 'Could not load dashboard data.');
                state.dashboard = dashboardRes.dashboard || {};
            });
        });
    }

    // Load from the database, then draw. Shows a message inside the table if it fails.
    function loadThen(render, bodyId, cols) {
        var body = bodyId ? $(bodyId) : null;
        if (body) {
            body.innerHTML = '<tr><td colspan="' + cols + '" style="text-align:center; color:#9092AD;">Loading...</td></tr>';
        }
        return refresh().then(render).catch(function (err) {
            if (body) {
                body.innerHTML = '<tr><td colspan="' + cols + '" style="text-align:center; color:#B3261E;">' +
                    esc(err && err.message ? err.message : 'Could not load data.') + '</td></tr>';
            } else {
                console.error(err);
            }
        });
    }

    // Prevents double-clicks from sending the same request twice.
    var busy = false;

    // send(action, body, onDone): POST, then onDone() only when the server says success.
    function send(action, body, onDone) {
        if (busy) return;
        busy = true;
        api(action, body).then(function (res) {
            busy = false;
            if (!res || !res.success) {
                var message = (res && res.message) || 'Something went wrong. Please try again.';
                if (action === 'saveUser') showUserNotice('Unable to save account', message);
                else alert(message);
                return;
            }
            // Saved. Reload the lists from the database, then redraw.
            return refresh().then(function () { onDone(res); }).catch(function () {
                alert('Saved, but the list could not be reloaded. Please refresh the page.');
            });
        }, function () {
            busy = false;
            networkError();
        });
    }

    /* ---------------------------------------------------------------
       Helpers
       --------------------------------------------------------------- */

    function $(id) { return document.getElementById(id); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function norm(s) { return String(s || '').trim().toLowerCase(); }

    function fmtDate(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + d.getFullYear();
    }

    function fmtTime(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        var h = d.getHours();
        var ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        if (h === 0) h = 12;
        return h + ':' + pad(d.getMinutes()) + ' ' + ampm;
    }

    function userById(id) { return state.users.filter(function (u) { return u.id === id; })[0]; }
    function tagById(id) { return state.tags.filter(function (t) { return t.id === id; })[0]; }

    function activeTagNames() {
        return state.tags.filter(function (t) { return t.status === 'active'; }).map(function (t) { return t.name; });
    }

    function listName(u) {
        var suf = u.suffix ? ' ' + u.suffix : '';
        return u.lastName + ', ' + u.firstName + (u.middleName ? ' ' + u.middleName : '') + suf;
    }

    function plainName(u) {
        var suf = u.suffix ? ' ' + u.suffix : '';
        return u.firstName + ' ' + u.lastName + suf;
    }

    function roleLabel(role) {
        if (ROLES[role]) return ROLES[role].label;
        var u = state.users.filter(function (x) { return x.role === role; })[0];
        return (u && u.roleLabel) || role;
    }

    function statusBadge(status) {
        return status === 'active'
            ? '<span class="act" data-status="active">Active</span>'
            : '<span class="inact" data-status="inactive">Inactive</span>';
    }

    function getActivityIcon(a) {
        if (a.category === 'tag') return '<i class="fa fa-tag"></i>';
        if (a.category === 'building') return '<i class="fa fa-building"></i>';
        if (a.category === 'room') return '<i class="fa fa-door-open"></i>';
        if (a.type === 'delete') return '<i class="fa fa-ban"></i>';
        var t = (a.text || '').toLowerCase();
        if (t.indexOf('student') > -1) return '<i class="fa fa-graduation-cap"></i>';
        if (t.indexOf('panelist') > -1) return '<i class="fa fa-chalkboard-user"></i>';
        if (t.indexOf('adviser') > -1) return '<i class="fa fa-display"></i>';
        if (t.indexOf('campus director') > -1) return '<i class="fa fa-city"></i>';
        if (t.indexOf('capstone coordinator') > -1) return '<i class="fa fa-folder-open"></i>';
        if (t.indexOf('dean') > -1) return '<i class="fa fa-user-tie"></i>';
        return '<i class="fa fa-user"></i>';
    }

    function getActivityBadgeClass(type) {
        if (type === 'edit') return 'badge-edit';
        if (type === 'delete') return 'badge-delete';
        return 'badge-create';
    }

    function openModal(id) { var el = $(id); if (el) el.style.display = 'flex'; }
    function closeModal(id) { var el = $(id); if (el) el.style.display = 'none'; }

    function closeModals() {
        var all = document.querySelectorAll('.modal-overlay');
        for (var i = 0; i < all.length; i++) all[i].style.display = 'none';
    }

    function clearUserFieldErrors() {
        var modal = $('userModal');
        if (!modal) return;
        modal.querySelectorAll('.input-fieldset.field-invalid').forEach(function (fieldset) {
            fieldset.classList.remove('field-invalid');
            fieldset.querySelectorAll('[aria-invalid="true"]').forEach(function (input) { input.removeAttribute('aria-invalid'); });
        });
        var error = $('userFormError');
        if (error) { error.textContent = ''; error.classList.remove('is-visible'); }
    }

    function markUserFieldsRequired(ids, message) {
        clearUserFieldErrors();
        var firstInput = null;
        ids.forEach(function (id) {
            var input = $(id);
            var fieldset = input && input.closest('.input-fieldset');
            if (!fieldset) return;
            fieldset.classList.remove('field-invalid');
            void fieldset.offsetWidth;
            fieldset.classList.add('field-invalid');
            input.setAttribute('aria-invalid', 'true');
            if (!firstInput) firstInput = input;
        });
        var error = $('userFormError');
        if (error) {
            error.textContent = message || 'Complete the highlighted required fields to continue.';
            error.classList.add('is-visible');
        }
        if (firstInput) firstInput.focus();
    }

    function clearUserFieldError(input) {
        var fieldset = input && input.closest('.input-fieldset');
        if (!fieldset) return;
        fieldset.classList.remove('field-invalid');
        fieldset.querySelectorAll('[aria-invalid="true"]').forEach(function (field) { field.removeAttribute('aria-invalid'); });
        var modal = $('userModal');
        var error = $('userFormError');
        if (modal && error && !modal.querySelector('.input-fieldset.field-invalid')) {
            error.textContent = '';
            error.classList.remove('is-visible');
        }
    }

    function showUserNotice(title, message) {
        if ($('userValidationTitle')) $('userValidationTitle').textContent = title || 'Unable to create account';
        if ($('userValidationMessage')) $('userValidationMessage').textContent = message || 'Please review the account details and try again.';
        openModal('userValidationModal');
    }

    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModals(); });
    document.addEventListener('click', function (e) {
        if (e.target && e.target.classList && e.target.classList.contains('modal-overlay')) e.target.style.display = 'none';
    });

    function renderPicker(boxId, gridId, selected, onToggle) {
        var box = $(boxId), grid = $(gridId);
        if (!box || !grid) return;

        box.innerHTML = selected.map(function (n) {
            return '<span class="modal-tag" data-tag="' + esc(n) + '">' + esc(n) + ' <i class="fa fa-times"></i></span>';
        }).join('');

        var names = activeTagNames();

        grid.innerHTML = names.map(function (n) {
            return '<div class="grid-tag' + (selected.indexOf(n) > -1 ? ' selected' : '') + '" data-tag="' + esc(n) + '">' + esc(n) + '</div>';
        }).join('') || '<span style="color:#9092AD; font-size:12px;">No active expertise tags yet. Add some in Expertise Tag.</span>';

        var handler = function (e) {
            var el = e.target.closest('[data-tag]');
            if (el) onToggle(el.getAttribute('data-tag'));
            e.stopPropagation();
        };
        box.onclick = handler;
        grid.onclick = handler;
    }

    function toggleIn(list, name) {
        var i = list.indexOf(name);
        if (i > -1) list.splice(i, 1); else list.push(name);
    }


    function bindCustomDropdowns() {
        document.querySelectorAll('.custom-select-box').forEach(function (box) {
            var toggle = box.querySelector('.select-selected');
            var menu = box.querySelector('.custom-select-dropdown');
            var hiddenSelect = box.querySelector('select');
            var textSpan = box.querySelector('.select-selected span');
            var iconElem = toggle ? toggle.querySelector('i:first-child') : null;

            if (toggle && menu) {
                toggle.addEventListener('click', function (e) {
                    document.querySelectorAll('.custom-select-dropdown').forEach(function (m) {
                        if (m !== menu) m.classList.remove('open');
                    });
                    document.querySelectorAll('.custom-select-box .select-selected[aria-expanded="true"]').forEach(function (item) {
                        if (item !== toggle) item.setAttribute('aria-expanded', 'false');
                    });

                    menu.classList.toggle('open');
                    if (toggle.hasAttribute('aria-expanded')) toggle.setAttribute('aria-expanded', String(menu.classList.contains('open')));
                    e.stopPropagation();
                });
                if (toggle.hasAttribute('aria-expanded')) {
                    toggle.addEventListener('keydown', function (e) {
                        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (!menu.classList.contains('open')) toggle.click();
                        } else if (e.key === 'Escape') {
                            menu.classList.remove('open');
                            toggle.setAttribute('aria-expanded', 'false');
                        }
                    });
                }
            }

            if (menu && hiddenSelect) {

                // Set the initial active option based on the hidden select
                menu.querySelectorAll('.select-option').forEach(function (opt) {
                    var val = opt.getAttribute('data-value');

                    opt.classList.toggle('active', val === hiddenSelect.value);

                    opt.addEventListener('click', function () {
                        var val = this.getAttribute('data-value');

                        // Update hidden select
                        hiddenSelect.value = val;

                        // Update displayed text
                        if (textSpan) {
                            textSpan.textContent = this.textContent.trim();
                        }

                        // Update selected icon
                        var optIcon = this.querySelector('i');
                        if (optIcon && iconElem) {
                            iconElem.className = optIcon.className;
                        }

                        // Remove active from all options
                        menu.querySelectorAll('.select-option').forEach(function (item) {
                            item.classList.remove('active');
                        });

                        // Add active to clicked option
                        this.classList.add('active');

                        // Close dropdown
                        menu.classList.remove('open');
                        if (toggle && toggle.hasAttribute('aria-expanded')) toggle.setAttribute('aria-expanded', 'false');

                        // Trigger filter
                        hiddenSelect.dispatchEvent(new Event('change', {
                            bubbles: true
                        }));
                    });
                });
            }
        });

        document.addEventListener('click', function () {
            document.querySelectorAll('.custom-select-dropdown').forEach(function (m) {
                m.classList.remove('open');
            });
            document.querySelectorAll('.custom-select-box .select-selected[aria-expanded="true"]').forEach(function (item) {
                item.setAttribute('aria-expanded', 'false');
            });
        });
    }

    /* ---------------------------------------------------------------
       Dashboard
       --------------------------------------------------------------- */


    function isAllowedSystemActivity(a) {
        var text = String(a.text || '').trim().toLowerCase();
        var action;

        // ADMIN
        if (text.startsWith('admin: ')) {
            action = text.substring(7);

            return (
                /^new (campus director|capstone coordinator|dean) account created:/.test(action) ||
                action.startsWith('account updated:') ||
                action.startsWith('account activated:') ||
                action.startsWith('account deactivated:') ||
                action.startsWith('new expertise tag created:') ||
                action.startsWith('expertise tag modified:') ||
                action.startsWith('expertise tag deleted:') ||
                action.startsWith('faculty profile updated:')
            );
        }

        // CAMPUS DIRECTOR
        if (text.startsWith('campus director: ')) {
            action = text.substring('campus director: '.length);

            return (
                /^building .+ added$/.test(action) ||
                /^building .+ details updated$/.test(action) ||
                /^building .+ status changed to /.test(action) ||
                /^building .+ deleted$/.test(action) ||
                /^room .+ added to /.test(action) ||
                /^room .+ details updated$/.test(action) ||
                /^room .+ status changed to /.test(action) ||
                /^room .+ deleted$/.test(action)
            );
        }

        // CAPSTONE COORDINATOR
        if (text.startsWith('capstone coordinator: ')) {
            action = text.substring('capstone coordinator: '.length);

            return (
                action.startsWith('panel and schedule generated for') ||
                action.startsWith('schedule submitted to the dean for') ||
                action.startsWith('schedule edited for')
            );
        }

        // DEAN
        return (
            text.startsWith('dean approved the defense schedule for') ||
            text.startsWith('dean rejected the defense schedule for')
        );
    }


    function renderDashboard() {
        if (!$('dash-total')) return;

        var chartEl = document.querySelector('.donut-chart');
        var statusFilterEl = $('role-status-filter');
        var chartStatus = chartEl && chartEl._statusFilter || (statusFilterEl ? statusFilterEl.value : 'all');
        var known = DIST.map(function (d) { return d.role; });
        var people = state.users.filter(function (u) { return known.indexOf(u.role) > -1; });
        function count(role, status) {
            return people.filter(function (u) {
                return u.role === role && (!status || (status === 'inactive' ? u.status !== 'active' : u.status === status));
            }).length;
        }
        function chartCount(role) { return count(role, chartStatus === 'all' ? null : chartStatus); }

        var totalPeople = state.dashboard && typeof state.dashboard.totalUsers === 'number' ? state.dashboard.totalUsers : state.users.filter(function (u) { return SINGLE_ROLES.indexOf(u.role) > -1; }).length;

        $('dash-total').textContent = totalPeople;
        if ($('dash-students')) $('dash-students').textContent = count('project-manager');
        if ($('dash-professors')) $('dash-professors').textContent = count('panelist');
        if ($('dash-advisers')) $('dash-advisers').textContent = count('adviser');
        if ($('dash-coordinators')) $('dash-coordinators').textContent = count('capstone-coordinator');
        if ($('dash-directors')) $('dash-directors').textContent = count('campus-director');
        if ($('dash-dean')) $('dash-dean').textContent = count('dean');

        $('dash-activity').innerHTML = state.activity
            .filter(isAllowedSystemActivity)
            .slice(0, 6)
            .map(function (a) {

                return '<tr>' +
                    '<td class="actdate">' +
                    '<div class="activity-date-wrapper">' +
                    '<span class="activity-badge ' + getActivityBadgeClass(a.type) + '">' + getActivityIcon(a) + '</span>' +
                    '<div>' +
                    '<span class="date-main">' + esc(fmtDate(a.at)) + '</span>' +
                    '<span class="time-sub">' + esc(fmtTime(a.at)) + '</span>' +
                    '</div>' +
                    '</div>' +
                    '</td>' +
                    '<td class="actname bold">' + esc(a.text) + '</td>' +
                    '</tr>';
            }).join('') || '<tr><td colspan="2" class="actdate">No recent activity</td></tr>';

        var dashboard = state.dashboard || {};
        $('dash-total-rooms').textContent = dashboard.roomSummary ? dashboard.roomSummary.totalRooms : 0;
        $('dash-total-defenses').textContent = dashboard.totalDefenses || 0;
        $('dash-under-review').textContent = dashboard.underReview || 0;
        renderRoomStatusChart(dashboard.roomSummary || {});
        function renderScheduleRows(targetId, rows) {
            var target = $(targetId);
            if (!target) return;
            target.innerHTML = (rows || []).map(function (row) {
                return '<tr' + (row.id ? ' data-sa-open data-id="' + esc(row.id) + '" tabindex="0" role="button" aria-label="View schedule for ' + esc(row.title || 'manuscript') + '"' : '') + '><td class="dashboard-manuscript"><strong>' + esc(row.title || 'Untitled') + '</strong>' +
                    (row.section ? '<small>' + esc(row.section) + '</small>' : '') + '</td>' +
                    '<td>' + esc(row.projectManager || '-') + '</td><td>' + esc(row.adviser || '-') + '</td>' +
                    '<td>' + esc(row.room || '-') + '</td><td>' + esc(row.date || '-') + '</td><td>' + esc(row.time || '-') + '</td></tr>';
            }).join('') || '<tr><td colspan="6" class="dashboard-empty">No records to show.</td></tr>';
        }
        renderScheduleRows('dash-to-submit', dashboard.toSubmit);
        renderScheduleRows('dash-to-approve', dashboard.toApprove);
        renderScheduleRows('dash-upcoming', dashboard.upcoming);
        var buildingTarget = $('dash-buildings');
        if (buildingTarget) {
            var buildings = dashboard.roomSummary && dashboard.roomSummary.buildings || [];
            var maxRooms = Math.max.apply(null, buildings.map(function (b) { return Number(b.roomCount) || 0; }).concat([1]));
            var buildingShades = ['#17324F', '#2B4E70', '#416B91', '#5D86AA', '#7DA2C1', '#A2BCD1', '#C5D5E2'];
            buildingTarget.innerHTML = buildings.map(function (b, index) {
                var count = Number(b.roomCount) || 0;
                var label = (b.name || '') + (b.code ? ' | ' + b.code : '');
                var width = Math.round(count / (maxRooms * 1.25) * 100);
                var shade = buildingShades[index % buildingShades.length];
                return '<div class="admin-building-row"><span class="admin-building-name" title="' + esc(label) + '">' + esc(label) + '</span><div class="admin-building-track" role="img" aria-label="' + esc(label) + ': ' + count + (count === 1 ? ' room' : ' rooms') + '"><i style="width:' + width + '%;background:' + shade + '"></i></div><strong>' + count + (count === 1 ? ' room' : ' rooms') + '</strong></div>';
            }).join('') || '<div class="dashboard-empty">No building data available.</div>';
        }

        var chartWrap = chartEl && chartEl.closest('.donut-chart-container');
        var hiddenRoles = chartEl && chartEl._hiddenRoles || {};
        if (chartEl) chartEl._statusFilter = chartStatus;
        if (statusFilterEl && !statusFilterEl._bound) {
            statusFilterEl._bound = true;
            statusFilterEl.addEventListener('change', function () {
                if (chartEl) chartEl._statusFilter = statusFilterEl.value;
                renderDashboard();
            });
        }
        $('dash-roles').innerHTML = DIST.map(function (d) {
            return '<button type="button" class="donut-legend-toggle" data-role="' + esc(d.role) + '" aria-pressed="' + String(!hiddenRoles[d.role]) + '" title="' + esc(d.label) + ': ' + chartCount(d.role) + ' users. Click to toggle this segment.">' +
                '<span class="legend-dot ' + d.dotCls + '"></span><span class="legend-label">' + esc(d.label) + '</span><strong>' + chartCount(d.role) + '</strong></button>';
        }).join('');

        // Donut chart based on the role distribution
        if (chartEl) {
            var cssVarMap = {
                'project-manager': '--projectmanager', 'panelist': '--panelist', 'adviser': '--adviser',
                'campus-director': '--campusdirector', 'capstone-coordinator': '--capstonecoordinator', 'dean': '--dean'
            };
            function point(radius, angle) {
                var radians = (angle - 90) * Math.PI / 180;
                return { x: 100 + radius * Math.cos(radians), y: 100 + radius * Math.sin(radians) };
            }
            function ringPath(start, end) {
                var outerStart = point(92, start), outerEnd = point(92, end);
                var innerEnd = point(58, end), innerStart = point(58, start);
                var large = end - start > 180 ? 1 : 0;
                if (end - start >= 359.99) {
                    var mid = start + 180, outerMid = point(92, mid), innerMid = point(58, mid);
                    return 'M ' + outerStart.x + ' ' + outerStart.y + ' A 92 92 0 1 1 ' + outerMid.x + ' ' + outerMid.y + ' A 92 92 0 1 1 ' + outerStart.x + ' ' + outerStart.y + ' L ' + innerStart.x + ' ' + innerStart.y + ' A 58 58 0 1 0 ' + innerMid.x + ' ' + innerMid.y + ' A 58 58 0 1 0 ' + innerStart.x + ' ' + innerStart.y + ' Z';
                }
                return 'M ' + outerStart.x + ' ' + outerStart.y + ' A 92 92 0 ' + large + ' 1 ' + outerEnd.x + ' ' + outerEnd.y + ' L ' + innerEnd.x + ' ' + innerEnd.y + ' A 58 58 0 ' + large + ' 0 ' + innerStart.x + ' ' + innerStart.y + ' Z';
            }
            var center = chartWrap.querySelector('.donut-center-total');
            function drawDonut(values) {
                var total = values.reduce(function (sum, value) { return sum + value; }, 0);
                var angle = 0;
                var svgMarkup = DIST.map(function (d, index) {
                    var value = values[index];
                    if (!value || !total) return '';
                    var sweep = value / total * 360;
                    var start = angle, end = angle + sweep;
                    angle = end;
                    var color = getComputedStyle(document.documentElement).getPropertyValue(cssVarMap[d.role]).trim() || '#ccc';
                    var visibleValue = Math.round(value), percent = Math.round(value / total * 100);
                    return '<path class="donut-segment" data-role="' + esc(d.role) + '" data-label="' + esc(d.label) + '" data-value="' + visibleValue + '" data-percent="' + percent + '" d="' + ringPath(start, end) + '" fill="' + esc(color) + '" aria-hidden="true" />';
                }).join('');
                chartEl.innerHTML = svgMarkup || '<circle cx="100" cy="100" r="75" fill="none" stroke="#E2E8F0" stroke-width="34" />';
                center.innerHTML = '<strong>' + Math.round(total) + '</strong><small>users</small>';
                chartEl.setAttribute('aria-label', 'Role distribution, ' + Math.round(total) + ' users shown.');
                chartEl._donutValues = values.slice();
            }
            if (chartEl._animFrame) window.cancelAnimationFrame(chartEl._animFrame);
            drawDonut(DIST.map(function (d) { return hiddenRoles[d.role] ? 0 : chartCount(d.role); }));
            chartEl._hiddenRoles = hiddenRoles;
            var tooltip = chartWrap.querySelector('.donut-tooltip');
            function hideTooltip() { tooltip.setAttribute('aria-hidden', 'true'); tooltip.innerHTML = ''; }
            function showTooltip(segment, event) {
                if (!segment) return hideTooltip();
                tooltip.innerHTML = '<strong>' + esc(segment.getAttribute('data-label')) + '</strong><span>' + segment.getAttribute('data-value') + ' users (' + segment.getAttribute('data-percent') + '%)</span>';
                if (event && typeof event.clientX === 'number') {
                    var bounds = chartWrap.getBoundingClientRect();
                    tooltip.style.left = (event.clientX - bounds.left) + 'px';
                    tooltip.style.top = (event.clientY - bounds.top) + 'px';
                }
                tooltip.setAttribute('aria-hidden', 'false');
            }
            function toggleRole(role) {
                hiddenRoles[role] = !hiddenRoles[role];
                var from = chartEl._donutValues.slice();
                var to = DIST.map(function (d) { return hiddenRoles[d.role] ? 0 : chartCount(d.role); });
                var started = null, duration = 220;
                if (chartEl._animFrame) window.cancelAnimationFrame(chartEl._animFrame);
                function frame(timestamp) {
                    if (started === null) started = timestamp;
                    var progress = Math.min(1, (timestamp - started) / duration);
                    var eased = 1 - Math.pow(1 - progress, 3);
                    drawDonut(from.map(function (value, index) { return value + (to[index] - value) * eased; }));
                    if (progress < 1) chartEl._animFrame = window.requestAnimationFrame(frame);
                    else chartEl._animFrame = 0;
                }
                chartEl._animFrame = window.requestAnimationFrame(frame);
            }
            if (!chartEl._eventsBound) {
                chartEl._eventsBound = true;
                chartEl.addEventListener('pointerover', function (event) {
                    var segment = event.target.closest('.donut-segment');
                    if (!segment) return;
                    segment.classList.add('is-hovered'); showTooltip(segment, event);
                });
                chartEl.addEventListener('pointerout', function (event) {
                    var segment = event.target.closest('.donut-segment');
                    if (!segment || segment.contains(event.relatedTarget)) return;
                    segment.classList.remove('is-hovered'); hideTooltip();
                });
            }
            var legend = document.getElementById('dash-roles');
            if (!chartEl._legendBound && legend) {
                chartEl._legendBound = true;
                legend.addEventListener('click', function (event) {
                    var button = event.target.closest('.donut-legend-toggle');
                    if (!button) return;
                    var role = button.getAttribute('data-role');
                    toggleRole(role);
                    button.setAttribute('aria-pressed', String(!hiddenRoles[role]));
                });
                legend.addEventListener('mouseover', function (event) {
                    var button = event.target.closest('.donut-legend-toggle');
                    if (button) {
                        chartEl.querySelectorAll('.is-hovered').forEach(function (item) { item.classList.remove('is-hovered'); });
                        var hovered = chartEl.querySelector('[data-role="' + button.getAttribute('data-role') + '"]');
                        if (hovered) { hovered.classList.add('is-hovered'); showTooltip(hovered, event); }
                    }
                });
                legend.addEventListener('mouseout', function (event) {
                    if (!event.relatedTarget || !event.relatedTarget.closest('.donut-legend-toggle')) { chartEl.querySelectorAll('.is-hovered').forEach(function (item) { item.classList.remove('is-hovered'); }); hideTooltip(); }
                });
            }
        }
    }

    function renderRoomStatusChart(summary) {
        var svg = $('dash-room-status-chart');
        var legend = $('dash-room-status-legend');
        var wrap = svg && svg.parentElement;
        if (!svg || !legend || !wrap) return;

        var values = { active: Number(summary.activeRooms) || 0, disabled: Number(summary.disabledRooms) || 0 };
        var colors = { active: '#246a86', disabled: '#6b97d6' };
        var hidden = svg._hiddenStatuses || {};
        $('dash-room-active').textContent = values.active;
        $('dash-room-disabled').textContent = values.disabled;

        function point(radius, angle) {
            var radians = (angle - 90) * Math.PI / 180;
            return { x: 100 + radius * Math.cos(radians), y: 100 + radius * Math.sin(radians) };
        }
        function ringPath(start, end) {
            var outerStart = point(92, start), outerEnd = point(92, end);
            var innerEnd = point(58, end), innerStart = point(58, start);
            var large = end - start > 180 ? 1 : 0;
            if (end - start >= 359.99) {
                var mid = start + 180, outerMid = point(92, mid), innerMid = point(58, mid);
                return 'M ' + outerStart.x + ' ' + outerStart.y + ' A 92 92 0 1 1 ' + outerMid.x + ' ' + outerMid.y + ' A 92 92 0 1 1 ' + outerStart.x + ' ' + outerStart.y + ' L ' + innerStart.x + ' ' + innerStart.y + ' A 58 58 0 1 0 ' + innerMid.x + ' ' + innerMid.y + ' A 58 58 0 1 0 ' + innerStart.x + ' ' + innerStart.y + ' Z';
            }
            return 'M ' + outerStart.x + ' ' + outerStart.y + ' A 92 92 0 ' + large + ' 1 ' + outerEnd.x + ' ' + outerEnd.y + ' L ' + innerEnd.x + ' ' + innerEnd.y + ' A 58 58 0 ' + large + ' 0 ' + innerStart.x + ' ' + innerStart.y + ' Z';
        }
        function draw(renderValues) {
            var total = renderValues.active + renderValues.disabled;
            var angle = 0;
            var segments = [
                { key: 'active', label: 'Active Rooms', color: colors.active, value: renderValues.active },
                { key: 'disabled', label: 'Disabled Rooms', color: colors.disabled, value: renderValues.disabled }
            ];
            var markup = segments.map(function (segment) {
                if (!segment.value || !total) return '';
                var sweep = segment.value / total * 360;
                var start = angle, end = angle + sweep;
                angle = end;
                var percent = Math.round(segment.value / total * 100);
                return '<path class="room-status-segment" data-status="' + segment.key + '" data-label="' + segment.label + '" data-value="' + Math.round(segment.value) + '" data-percent="' + percent + '" d="' + ringPath(start, end) + '" fill="' + segment.color + '" aria-hidden="true" />';
            }).join('');
            svg.innerHTML = markup || '<circle cx="100" cy="100" r="75" fill="none" stroke="#e2e8f0" stroke-width="34" />';
            $('dash-room-status-total').textContent = String(parseInt(Math.round(total), 10));
            svg.setAttribute('aria-label', 'Room status, ' + total + ' rooms shown.');
        }

        var initialValues = { active: hidden.active ? 0 : values.active, disabled: hidden.disabled ? 0 : values.disabled };
        draw(initialValues);
        svg._currentStatusValues = initialValues;
        svg._hiddenStatuses = hidden;
        function hideTooltip() {
            var tooltip = $('dash-room-status-tooltip');
            tooltip.setAttribute('aria-hidden', 'true');
            tooltip.textContent = '';
        }
        function showTooltip(segment, event) {
            if (!segment) return hideTooltip();
            var tooltip = $('dash-room-status-tooltip');
            tooltip.innerHTML = '<strong>' + segment.getAttribute('data-label') + '</strong><span>' + segment.getAttribute('data-value') + ' rooms (' + segment.getAttribute('data-percent') + '%)</span>';
            var bounds = wrap.getBoundingClientRect();
            tooltip.style.left = (event.clientX - bounds.left) + 'px';
            tooltip.style.top = (event.clientY - bounds.top) + 'px';
            tooltip.setAttribute('aria-hidden', 'false');
        }
        if (!svg._eventsBound) {
            svg._eventsBound = true;
            svg.addEventListener('pointerover', function (event) {
                var segment = event.target.closest('.room-status-segment');
                if (segment) { segment.classList.add('is-hovered'); showTooltip(segment, event); }
            });
            svg.addEventListener('pointerout', function (event) {
                var segment = event.target.closest('.room-status-segment');
                if (segment) { segment.classList.remove('is-hovered'); hideTooltip(); }
            });
            legend.addEventListener('click', function (event) {
                var button = event.target.closest('[data-room-status]');
                if (!button) return;
                var key = button.getAttribute('data-room-status');
                hidden[key] = !hidden[key];
                button.setAttribute('aria-pressed', String(!hidden[key]));
                var from = svg._currentStatusValues || initialValues;
                var to = { active: hidden.active ? 0 : values.active, disabled: hidden.disabled ? 0 : values.disabled };
                var started = null;
                if (svg._statusAnimFrame) window.cancelAnimationFrame(svg._statusAnimFrame);
                function frame(timestamp) {
                    if (started === null) started = timestamp;
                    var progress = Math.min(1, (timestamp - started) / 220);
                    var eased = 1 - Math.pow(1 - progress, 3);
                    var current = {
                        active: from.active + (to.active - from.active) * eased,
                        disabled: from.disabled + (to.disabled - from.disabled) * eased
                    };
                    draw(current);
                    svg._currentStatusValues = current;
                    if (progress < 1) svg._statusAnimFrame = window.requestAnimationFrame(frame);
                    else svg._statusAnimFrame = 0;
                }
                svg._statusAnimFrame = window.requestAnimationFrame(frame);
            });
            legend.addEventListener('pointerover', function (event) {
                var button = event.target.closest('[data-room-status]');
                if (!button) return;
                var segment = svg.querySelector('[data-status="' + button.getAttribute('data-room-status') + '"]');
                if (segment) segment.classList.add('is-hovered');
            });
            legend.addEventListener('pointerout', function (event) {
                if (!event.relatedTarget || !event.relatedTarget.closest('[data-room-status]')) {
                    svg.querySelectorAll('.is-hovered').forEach(function (segment) { segment.classList.remove('is-hovered'); });
                    hideTooltip();
                }
            });
        }
        legend.querySelectorAll('[data-room-status]').forEach(function (button) {
            var key = button.getAttribute('data-room-status');
            button.setAttribute('aria-pressed', String(!hidden[key]));
        });
    }

    function initDashboard() {
        if (!$('dash-total')) return;

        bindCustomDropdowns();

        var welcome = $('dash-welcome');
        if (welcome) {
            try {
                var me = JSON.parse(localStorage.getItem('loggedInUser') || 'null');
                if (me && me.lastName) welcome.textContent = 'Welcome back, ' + me.lastName + '!';
            } catch (e) { }
        }

        loadThen(renderDashboard, null, 0);
    }

    /* ---------------------------------------------------------------
       Expertise tags
       --------------------------------------------------------------- */

    var editTagId = null;

    function renderTags() {
        var body = $('tags-tbody');
        if (!body) return;

        var q = norm($('searchInput').value);
        var st = $('statusFilter') ? $('statusFilter').value : 'all';

        var list = state.tags.filter(function (t) {
            var matchesSearch = !q || norm(t.name + ' ' + t.description).indexOf(q) > -1;
            return matchesSearch && (st === 'all' || t.status === st);
        });

        list = paginateAdminRows(list, 'tags', norm($('searchInput').value) + '|' + st);
        body.innerHTML = list.map(function (t) {
            return '<tr>' +
                '<td class="name bold">' + esc(t.name) + '</td>' +
                '<td class="desc bold">' + esc(t.description) + '</td>' +
                '<td class="status bold">' + statusBadge(t.status) + '</td>' +
                '<td class="action bold">' +
                '<i class="fa fa-edit" onclick="AD.openEditTag(\'' + esc(t.id) + '\')"></i>' +
                '<i class="fa fa-trash" onclick="AD.deleteTag(\'' + esc(t.id) + '\')"></i>' +
                '</td></tr>';
        }).join('') || '<tr><td colspan="4" style="text-align:center; color:#9092AD;">No expertise tags found</td></tr>';
    }

    function initTags() {
        if (!$('tags-tbody')) return;
        $('searchInput').addEventListener('input', renderTags);
        $('statusFilter').addEventListener('change', renderTags);
        bindCustomDropdowns();
        loadThen(renderTags, 'tags-tbody', 4);
    }

    function tagNameTaken(name, ignoreId) {
        return state.tags.some(function (t) { return t.id !== ignoreId && norm(t.name) === norm(name); });
    }

    function openAddTag() {
        $('addTagName').value = '';
        $('addTagDesc').value = '';
        openModal('addModal');
    }

    function saveNewTag() {
        var name = $('addTagName').value.trim();
        var desc = $('addTagDesc').value.trim();
        if (!name || !desc) return;
        if (tagNameTaken(name, null)) { alert('An expertise tag with that name already exists.'); return; }

        send('saveTag', { name: name, description: desc, status: 'active' }, function () {
            closeModal('addModal');
            renderTags();
            notify('Expertise tag created', 'Successfully created "' + name + '".');
        });
    }

    function openEditTag(id) {
        var t = tagById(id);
        if (!t) return;
        editTagId = id;
        $('editTagName').value = t.name;
        $('editTagDesc').value = t.description;
        $('statusActive').checked = (t.status === 'active');
        $('statusInactive').checked = (t.status !== 'active');
        openModal('editModal');
    }

    function saveEditedTag() {
        var t = tagById(editTagId);
        if (!t) { closeModal('editModal'); return; }
        var name = $('editTagName').value.trim();
        var desc = $('editTagDesc').value.trim();
        if (!name || !desc) return;
        if (tagNameTaken(name, t.id)) { alert('An expertise tag with that name already exists.'); return; }

        var status = $('statusActive').checked ? 'active' : 'inactive';

        send('saveTag', { id: t.id, name: name, description: desc, status: status }, function () {
            closeModal('editModal');
            editTagId = null;
            renderTags();
            notify('Expertise tag updated', 'Successfully edited "' + name + '".');
        });
    }

    var delTagId = null;

    function deleteTag(id) {
        var t = tagById(id);
        if (!t) return;
        delTagId = id;
        if ($('delTagModalText')) {
            $('delTagModalText').innerHTML = 'Do you really want to delete <strong>' + esc(t.name) + '</strong>?<br />This process cannot be undone';
        }
        openModal('delTagModal');
    }

    function confirmDelTag() {
        if (!delTagId) { closeModal('delTagModal'); return; }

        // the list is reloaded before this callback runs, so read the name now
        var deletedTag = tagById(delTagId);
        var deletedName = deletedTag ? deletedTag.name : 'Expertise tag';

        send('deleteTag', { id: delTagId }, function () {
            delTagId = null;
            closeModal('delTagModal');
            renderTags();
            if ($('tagDeletedMessage')) $('tagDeletedMessage').textContent = deletedName + ' was deleted successfully.';
            openModal('tagDeletedModal');
        });
    }

    /* ---------------------------------------------------------------
       Faculty profile
       --------------------------------------------------------------- */

    var facultyEditId = null, facultySelected = [];

    function renderFaculty() {
        var body = $('faculty-tbody');
        if (!body) return;

        var q = norm($('searchInput').value);

        var list = state.users.filter(function (u) {
            return (u.role === 'panelist' || u.role === 'adviser') &&
                (!q || norm(plainName(u) + ' ' + listName(u) + ' ' + u.expertise.join(' ')).indexOf(q) > -1);
        });

        list.sort(function (a, b) { return listName(a).localeCompare(listName(b)); });

        list = paginateAdminRows(list, 'faculty', q);
        body.innerHTML = list.map(function (u) {
            var tags = u.expertise.map(function (n) { return '<span class="tag">' + esc(n) + '</span>'; }).join('') ||
                '<span style="color:#9092AD; font-size:12px;">No expertise tags yet</span>';
            return '<tr>' +
                '<td class="name bold">' + esc(plainName(u)) + '</td>' +
                '<td class="expertise">' + tags + '</td>' +
                '<td class="action bold"><i class="fa fa-edit" onclick="AD.openEditFaculty(\'' + esc(u.id) + '\')"></i></td>' +
                '</tr>';
        }).join('') || '<tr><td colspan="3" style="text-align:center; color:#9092AD;">No faculty found</td></tr>';
    }

    function renderFacultyPicker() {
        renderPicker('selectedTagsBox', 'systemTagsGrid', facultySelected, function (name) {
            toggleIn(facultySelected, name);
            renderFacultyPicker();
        });
    }

    function initFaculty() {
        if (!$('faculty-tbody')) return;
        $('searchInput').addEventListener('input', renderFaculty);
        loadThen(renderFaculty, 'faculty-tbody', 3);
    }

    function openEditFaculty(id) {
        var u = userById(id);
        if (!u) return;
        facultyEditId = id;
        var active = activeTagNames();
        facultySelected = u.expertise.filter(function (n) { return active.indexOf(n) > -1; });
        $('facultyName').value = plainName(u);
        renderFacultyPicker();
        openModal('editFacultyModal');
    }

    function saveExpertise() {
        if (!facultyEditId) { closeModal('editFacultyModal'); return; }

        var fu = userById(facultyEditId);
        var fname = fu ? plainName(fu) : 'the faculty member';

        send('saveFaculty', { id: facultyEditId, expertise: facultySelected.slice() }, function () {
            facultyEditId = null;
            closeModal('editFacultyModal');
            renderFaculty();
            notify('Faculty profile updated', 'Successfully edited ' + fname + '.');
        });
    }

    /* ---------------------------------------------------------------
       User management
       --------------------------------------------------------------- */

    var isEditMode = false, editUserId = null, currentPrefix = '', userSelected = [];

    function renderUsers() {
        var body = $('users-tbody');
        if (!body) return;

        var q = norm($('searchInput').value);
        var role = $('roleFilter').value;
        var st = $('statusFilter').value;


        var allowedRoles = [
            'admin',
            'dean',
            'campus-director',
            'capstone-coordinator'
        ];

        var list = state.users.filter(function (u) {
            var isAllowed = allowedRoles.indexOf(u.role) !== -1;

            var matchesSearch = !q ||
                norm(listName(u) + ' ' + u.email).indexOf(q) > -1;

            return isAllowed &&
                matchesSearch &&
                (role === 'all' || u.role === role) &&
                (st === 'all' || u.status === st);
        });


        // Sort by role hierarchy, then by name
        list.sort(function (a, b) {
            var ia = ROLE_ORDER.indexOf(a.role), ib = ROLE_ORDER.indexOf(b.role);
            if (ia < 0) ia = ROLE_ORDER.length;
            if (ib < 0) ib = ROLE_ORDER.length;
            var d = ia - ib;
            return d !== 0 ? d : listName(a).localeCompare(listName(b));
        });

        list = paginateAdminRows(list, 'users', q + '|' + role + '|' + st);
        body.innerHTML = list.map(function (u) {
            var r = ROLES[u.role] || { label: u.roleLabel || u.role, cls: '' };
            var roleIcon = '<i class="fa fa-user"></i>';
            if (u.role === 'admin') roleIcon = '<i class="fa fa-user-gear"></i>';
            else if (u.role === 'panelist') roleIcon = '<i class="fa fa-pen-nib"></i>';
            else if (u.role === 'campus-director') roleIcon = '<i class="fa fa-building"></i>';
            else if (u.role === 'project-manager') roleIcon = '<i class="fa fa-graduation-cap"></i>';
            else if (u.role === 'capstone-coordinator') roleIcon = '<i class="fa fa-folder-open"></i>';
            else if (u.role === 'dean') roleIcon = '<i class="fa fa-user-tie"></i>';
            else if (u.role === 'adviser') roleIcon = '<i class="fa fa-chalkboard-user"></i>';

            return '<tr>' +
                '<td class="name bold">' + esc(listName(u)) + '</td>' +
                '<td class="email bold">' + esc(u.email) + '</td>' +
                '<td class="role bold"><span class="' + r.cls + '" data-role="' + esc(u.role) + '">' + roleIcon + ' ' + esc(r.label) + '</span></td>' +
                '<td class="status bold">' + statusBadge(u.status) + '</td>' +
                // Admin accounts have no actions (they cannot be edited or deleted).
                (u.role === 'admin'
                    ? '<td class="action bold"></td>'
                    : '<td class="action bold">' +
                    '<i class="fa fa-edit" onclick="AD.editUser(\'' + esc(u.id) + '\')"></i>' +
                    '<i class="fa fa-trash" onclick="AD.deleteUser(\'' + esc(u.id) + '\')"></i>' +
                    '</td>') +
                '</tr>';
        }).join('') || '<tr><td colspan="5" style="text-align:center; color:#9092AD;">No users found</td></tr>';
    }

    function formatDigits(digits) {
        var cleaned = String(digits).replace(/\D/g, '').slice(0, 6);
        return cleaned.length > 2 ? cleaned.slice(0, 2) + '-' + cleaned.slice(2) : cleaned;
    }

    // Existing ID numbers are shown as they are stored (e.g. "2026-0001").
    function updateIdPrefix(role, existingId) {
        var idInput = $('modalIdInput');
        if (role === 'campus-director') currentPrefix = 'CD-';
        else if (role === 'capstone-coordinator') currentPrefix = 'CC-';
        else if (role === 'dean') currentPrefix = 'DEAN-';
        else if (role === 'panelist' || role === 'adviser') currentPrefix = 'PROF-';
        else currentPrefix = '';
        if (idInput) {
            idInput.placeholder = currentPrefix + '12-3456';
            if (existingId) {
                idInput.value = existingId;
            } else {
                idInput.value = currentPrefix + formatDigits('');
            }
        }
    }

    function renderUserPicker() {
        renderPicker('selectedTagsBox', 'systemTagsGrid', userSelected, function (name) {
            toggleIn(userSelected, name);
            renderUserPicker();
        });
    }

    function handleRoleUIChange(role) {
        if ($('fieldProgram')) $('fieldProgram').style.display = 'none';
        if ($('fieldProfessor')) $('fieldProfessor').style.display = 'none';
        if ($('fieldCoordProgram')) $('fieldCoordProgram').style.display = role === 'capstone-coordinator' ? 'flex' : 'none';

        if (role === 'project-manager') {
            if ($('fieldProgram')) $('fieldProgram').style.display = 'flex';
        } else if (role === 'panelist' || role === 'adviser') {
            // Expertise tags are ONLY displayed during Creation, NOT during Edit mode
            if (!isEditMode && $('fieldProfessor')) {
                $('fieldProfessor').style.display = 'flex';
                renderUserPicker();
            }
        }
    }

    function updateStudentSectionPrefix(prog) {
        var secInput = $('sectionInput');
        if (!secInput) return;
        var currentVal = secInput.value;
        var prefix = '';
        if (prog === 'BSIT') prefix = 'SBIT-';
        else if (prog === 'BSIS') prefix = 'SBIS-';
        else if (prog === 'BSCS') prefix = 'SBCS-';

        if (prefix) {
            var rest = currentVal.replace(/^(SBIT-|SBIS-|SBCS-)/i, '');
            secInput.value = prefix + rest;
        }
    }


    function setRoleOptions() {
        var roleSel = $('modalRoleSelect');
        if (!roleSel) return;

        roleSel.innerHTML =
            '<option value="campus-director">Campus Director</option>' +
            '<option value="capstone-coordinator">Capstone Coordinator</option>' +
            '<option value="dean">Dean</option>';
    }


    // Advisers shown in the student form: panelists/advisers that are active
    // (plus the one already chosen, even if that person was deactivated later).
    function fillAdviserSelect(selectedId) {
        var profs = state.users.filter(function (u) {
            return (u.role === 'panelist' || u.role === 'adviser') && (u.status === 'active' || u.id === selectedId);
        });
        profs.sort(function (a, b) { return listName(a).localeCompare(listName(b)); });

        var sel = $('professorInput');
        if (!sel) return;
        sel.innerHTML = profs.length
            ? '<option value=""' + (selectedId ? '' : ' selected') + ' disabled>Select Adviser</option>' +
            profs.map(function (u) {
                return '<option value="' + esc(u.id) + '"' + (u.id === selectedId ? ' selected' : '') + '>' + esc(plainName(u)) + '</option>';
            }).join('')
            : '<option value="" selected disabled>No professor/adviser available</option>';
    }

    // The account request (sent by an Adviser) this "Create" answers, or '' for a normal create.
    var requestId = '';

    // Temporary password: 12 characters (upper, lower, number, symbol), made with the browser's secure random.
    function newTempPassword() {
        var sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%^&*()-_=+[]'];
        var all = sets.join('');
        var rnd = function (n) {
            var a = new Uint32Array(1), max = Math.floor(4294967296 / n) * n;
            do { window.crypto.getRandomValues(a); } while (a[0] >= max);
            return a[0] % n;
        };
        var out = sets.map(function (set) { return set.charAt(rnd(set.length)); });
        while (out.length < 12) out.push(all.charAt(rnd(all.length)));
        for (var i = out.length - 1; i > 0; i--) {
            var k = rnd(i + 1), t = out[i]; out[i] = out[k]; out[k] = t;
        }
        var input = $('passwordInput');
        if (input) { input.value = out.join(''); input.type = 'password'; }
        setPwEye(false);
    }

    function setPwEye(visible) {
        var btn = $('pwToggleBtn');
        if (!btn) return;
        btn.innerHTML = '<i class="fas ' + (visible ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
        btn.title = visible ? 'Hide password' : 'Show password';
        btn.setAttribute('aria-label', btn.title);
    }

    function togglePw() {
        var input = $('passwordInput');
        if (!input) return;
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        setPwEye(show);
    }

    document.addEventListener('DOMContentLoaded', function () {
        if ($('pwToggleBtn')) $('pwToggleBtn').addEventListener('click', togglePw);
        if ($('pwRegenBtn')) $('pwRegenBtn').addEventListener('click', newTempPassword);
    });

    function openCreateUser() {
        clearUserFieldErrors();
        isEditMode = false;
        editUserId = null;
        requestId = '';
        if ($('modalHeaderTitle')) $('modalHeaderTitle').innerText = 'CREATE USER ACCOUNT';
        if ($('passwordGroup')) $('passwordGroup').style.display = 'flex';
        if ($('statusGroup')) $('statusGroup').style.display = 'none';

        if ($('lastNameInput')) $('lastNameInput').value = '';
        if ($('firstNameInput')) $('firstNameInput').value = '';
        if ($('middleNameInput')) $('middleNameInput').value = '';
        if ($('suffixSelect')) $('suffixSelect').value = '';
        if ($('emailInput')) $('emailInput').value = '';
        if ($('programSelect')) $('programSelect').selectedIndex = 0;
        if ($('coordProgramSelect')) $('coordProgramSelect').selectedIndex = 0;
        if ($('sectionInput')) $('sectionInput').value = '';
        fillAdviserSelect('');
        newTempPassword();
        if ($('statusActive')) $('statusActive').checked = true;
        userSelected = [];

        setRoleOptions();

        if ($('modalRoleSelect')) {
            $('modalRoleSelect').value = 'campus-director';
        }

        updateIdPrefix('campus-director');
        handleRoleUIChange('campus-director');
        openModal('userModal');
    }

    // "Create" on a student's account request: the same Create modal, filled in from the request.
    function openCreateFromRequest(r) {
        openCreateUser();
        requestId = r.id;

        if ($('lastNameInput')) $('lastNameInput').value = r.lastName || '';
        if ($('firstNameInput')) $('firstNameInput').value = r.firstName || '';
        if ($('middleNameInput')) $('middleNameInput').value = r.middleName || '';
        if ($('suffixSelect')) $('suffixSelect').value = r.suffix || '';
        if ($('emailInput')) $('emailInput').value = r.email || '';
        if ($('modalIdInput')) $('modalIdInput').value = r.idNumber || '';
        if ($('programSelect')) $('programSelect').value = r.program || '';
        if ($('sectionInput')) $('sectionInput').value = r.section || '';
        fillAdviserSelect(r.adviserId || '');
    }

    // /Admin/UserManagement/usermanagement?request=<id>  (from the notification drawer's "Create")
    function openRequestFromUrl() {
        var m = window.location.search.match(/[?&]request=([0-9a-fA-F]+)/);
        if (!m) return;

        // so a refresh does not open it again
        if (window.history && history.replaceState) history.replaceState(null, '', window.location.pathname);

        api('requestInfo?id=' + m[1]).then(function (res) {
            if (!res || !res.success) {
                alert((res && res.message) || 'That account request could not be opened.');
                return;
            }
            openCreateFromRequest(res.request);
        }, networkError);
    }

    function editUser(id) {
        var u = userById(id);
        if (!u) return;
        if (u.role === 'admin') { alert('Admin accounts cannot be edited.'); return; }

        isEditMode = true;
        editUserId = id;
        if ($('modalHeaderTitle')) $('modalHeaderTitle').innerText = 'EDIT USER ACCOUNT';
        if ($('passwordGroup')) $('passwordGroup').style.display = 'none';
        if ($('statusGroup')) $('statusGroup').style.display = 'flex';

        if ($('lastNameInput')) $('lastNameInput').value = u.lastName;
        if ($('firstNameInput')) $('firstNameInput').value = u.firstName;
        if ($('middleNameInput')) $('middleNameInput').value = u.middleName;
        if ($('suffixSelect')) $('suffixSelect').value = u.suffix || '';
        if ($('emailInput')) $('emailInput').value = u.email;
        if ($('statusActive')) $('statusActive').checked = (u.status === 'active');
        if ($('statusInactive')) $('statusInactive').checked = (u.status !== 'active');


        setRoleOptions();
        if ($('modalRoleSelect')) $('modalRoleSelect').value = u.role;
        updateIdPrefix(u.role, u.idNumber);

        if ($('programSelect')) $('programSelect').value = u.program || '';
        if ($('coordProgramSelect')) $('coordProgramSelect').value = u.role === 'capstone-coordinator' ? (u.program || '') : '';
        if ($('sectionInput')) $('sectionInput').value = u.section || '';
        fillAdviserSelect(u.adviserId || '');

        handleRoleUIChange(u.role);
        openModal('userModal');
    }

    function saveUser() {
        var lastName = $('lastNameInput') ? $('lastNameInput').value.trim() : '';
        var firstName = $('firstNameInput') ? $('firstNameInput').value.trim() : '';
        var middleName = $('middleNameInput') ? $('middleNameInput').value.trim() : '';
        var suffix = $('suffixSelect') ? $('suffixSelect').value : '';
        var email = $('emailInput') ? $('emailInput').value.trim() : '';
        var role = $('modalRoleSelect') ? $('modalRoleSelect').value : 'project-manager';

        if (!lastName || !firstName || !email) {
            var missing = [];
            if (!lastName) missing.push('lastNameInput');
            if (!firstName) missing.push('firstNameInput');
            if (!email) missing.push('emailInput');
            markUserFieldsRequired(missing, 'Complete the highlighted required fields to continue.');
            return;
        }

        var emailTaken = state.users.some(function (o) { return o.id !== editUserId && norm(o.email) === norm(email); });
        if (emailTaken) { showUserNotice('Email already in use', 'That email is already used by another account.'); return; }

        var isCoord = role === 'capstone-coordinator';
        var coordProgram = isCoord && $('coordProgramSelect') ? $('coordProgramSelect').value || '' : '';
        if (isCoord) {
            if (!coordProgram) { markUserFieldsRequired(['coordProgramSelect'], 'Select a program for the Capstone Coordinator account.'); return; }
            var progTaken = state.users.some(function (o) { return o.id !== editUserId && o.role === role && o.program === coordProgram; });
            if (progTaken) { showUserNotice('Coordinator already exists', 'There is already a Capstone Coordinator for ' + coordProgram + '. Only one per program is allowed.'); return; }
        }

        if (SINGLE_ROLES.indexOf(role) > -1 && !isCoord) {
            var roleTaken = state.users.some(function (o) { return o.id !== editUserId && o.role === role; });
            if (roleTaken) { showUserNotice('Account already exists', 'There is already a ' + roleLabel(role) + ' account. Only one is allowed, so edit or delete the existing one first.'); return; }
        }

        var idValue = $('modalIdInput') ? $('modalIdInput').value.trim() : '';
        if (idValue === currentPrefix) idValue = '';

        var isPM = role === 'project-manager';
        var program = isPM && $('programSelect') ? $('programSelect').value || '' : '';
        var section = isPM && $('sectionInput') ? $('sectionInput').value.trim() : '';
        if (isPM && (!program || !section)) {
            var missingStudentFields = [];
            if (!program) missingStudentFields.push('programSelect');
            if (!section) missingStudentFields.push('sectionInput');
            markUserFieldsRequired(missingStudentFields, 'Select the student program and enter the section.');
            return;
        }

        var payload = {
            id: isEditMode ? editUserId : '',
            lastName: lastName,
            firstName: firstName,
            middleName: middleName,
            suffix: suffix,
            email: email,
            role: role,
            idNumber: idValue,
            program: isCoord ? coordProgram : program,
            section: section,
            adviserId: isPM && $('professorInput') ? $('professorInput').value || '' : '',
            status: isEditMode && $('statusInactive') && $('statusInactive').checked ? 'inactive' : 'active',
            password: isEditMode ? '' : ($('passwordInput') ? $('passwordInput').value : ''),   // the temporary password shown in the form
            requestId: isEditMode ? '' : requestId,
            expertise: (!isEditMode && (role === 'panelist' || role === 'adviser')) ? userSelected.slice() : []
        };

        var wasEdit = isEditMode;
        var shownName = (firstName + ' ' + lastName + (suffix ? ' ' + suffix : '')).trim();

        send('saveUser', payload, function (res) {
            closeModal('userModal');
            renderUsers();
            notify(wasEdit ? 'User updated' : 'User created',
                'Successfully ' + (wasEdit ? 'edited ' : 'created ') + shownName + '.');
            if (!wasEdit && res && res.tempPassword) showTempPassword(shownName, email, res.tempPassword, res);
        });
    }

    // The generated password is shown once so the admin can hand it over.
    function showTempPassword(name, email, pass, res) {
        if ($('tempPassText')) $('tempPassText').textContent = 'Temporary password for ' + name + ' (' + email + '):';
        if ($('tempPassValue')) $('tempPassValue').textContent = pass;
        var mail = $('tempPassMail');
        if (mail) {
            if (res && res.emailSent) { mail.textContent = 'The login details were also emailed to ' + email + '.'; mail.style.color = '#1E7A3C'; }
            else { mail.textContent = 'Email not sent: ' + ((res && res.emailError) || 'unknown reason') + ' Please give the password to the user yourself.'; mail.style.color = '#A33F53'; }
        }
        var copy = $('tempPassCopy');
        if (copy) {
            copy.textContent = 'Copy';
            copy.onclick = function () {
                var done = function () { copy.textContent = 'Copied!'; };
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(pass).then(done, function () { });
                else {
                    var t = document.createElement('textarea');
                    t.value = pass; document.body.appendChild(t); t.select();
                    try { document.execCommand('copy'); done(); } catch (e) { }
                    document.body.removeChild(t);
                }
            };
        }
        openModal('tempPassModal');
    }

    var delUserId = null;

    function deleteUser(id) {
        var u = userById(id);
        if (!u) return;
        if (u.role === 'admin') { alert('Admin accounts cannot be deleted.'); return; }
        delUserId = id;
        if ($('delUserModalText')) {
            $('delUserModalText').innerHTML = 'Do you really want to delete <strong>' + esc(plainName(u)) + ' (' + esc(roleLabel(u.role)) + ')</strong>?<br />This process cannot be undone';
        }
        openModal('delUserModal');
    }

    function confirmDelUser() {
        if (!delUserId) { closeModal('delUserModal'); return; }
        var user = userById(delUserId);
        var deletedName = user ? plainName(user) : 'User account';

        send('deleteUser', { id: delUserId }, function () {
            delUserId = null;
            closeModal('delUserModal');
            renderUsers();
            if ($('userDeletedMessage')) $('userDeletedMessage').textContent = deletedName + ' was deleted successfully.';
            openModal('userDeletedModal');
        });
    }

    function initUsers() {
        if (!$('users-tbody')) return;

        if ($('searchInput')) $('searchInput').addEventListener('input', renderUsers);
        if ($('roleFilter')) $('roleFilter').addEventListener('change', renderUsers);
        if ($('statusFilter')) $('statusFilter').addEventListener('change', renderUsers);

        if ($('openModalBtn')) $('openModalBtn').addEventListener('click', openCreateUser);
        if ($('confirmBtn')) $('confirmBtn').addEventListener('click', saveUser);
        if ($('cancelBtn')) $('cancelBtn').addEventListener('click', function () { closeModal('userModal'); clearUserFieldErrors(); });
        var userForm = $('userModal') && $('userModal').querySelector('.modal-form');
        if (userForm) {
            userForm.addEventListener('input', function (event) { clearUserFieldError(event.target); });
            userForm.addEventListener('change', function (event) { clearUserFieldError(event.target); });
        }

        if ($('modalRoleSelect')) {
            $('modalRoleSelect').addEventListener('change', function (e) {
                updateIdPrefix(e.target.value);
                handleRoleUIChange(e.target.value);
            });
        }

        if ($('programSelect')) {
            $('programSelect').addEventListener('change', function (e) {
                updateStudentSectionPrefix(e.target.value);
            });
        }

        if ($('modalIdInput')) {
            $('modalIdInput').addEventListener('input', function () {
                var val = this.value;
                if (val.indexOf(currentPrefix) !== 0) val = currentPrefix;
                this.value = currentPrefix + formatDigits(val.substring(currentPrefix.length));
            });
        }

        bindCustomDropdowns();
        loadThen(renderUsers, 'users-tbody', 5).then(openRequestFromUrl);
    }

    window.AD = {
        refresh: refresh,
        openAddTag: openAddTag,
        saveNewTag: saveNewTag,
        openEditTag: openEditTag,
        saveEditedTag: saveEditedTag,
        deleteTag: deleteTag,
        confirmDelTag: confirmDelTag,
        openEditFaculty: openEditFaculty,
        saveExpertise: saveExpertise,
        openCreateUser: openCreateUser,
        editUser: editUser,
        deleteUser: deleteUser,
        confirmDelUser: confirmDelUser,
        closeModals: closeModals
    };

    document.addEventListener('DOMContentLoaded', function () {
        initDashboard();
        initTags();
        initFaculty();
        initUsers();
    });
})();
