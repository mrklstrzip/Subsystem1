/* Admin - Room Management (view only).
   Same Rooms / Buildings lists as the Campus Director's Room Management, read from AdminApi/roomState.
   There is no add / edit / delete here. */
(function () {
    'use strict';

    var API = '/Admin/AdminApi/';
    var LOGIN_URL = '/Auth/Login/login';
    var state = { buildings: [], rooms: [] };

    function $(id) { return document.getElementById(id); }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function norm(s) { return String(s || '').trim().toLowerCase(); }
    function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
    function shortBldg(name) { return String(name || '').replace(/Building/i, 'Bldg.'); }
    function bldgById(id) { return state.buildings.filter(function (b) { return b.id === id; })[0]; }

    function statusPill(status, note) {
        var cls = status === 'Active' ? 'rmx-active' : (status === 'Under Maintenance' ? 'rmx-maint' : 'rmx-unavail');
        return '<span class="rmx-pill ' + cls + '"' + (note ? ' title="' + esc(note) + '"' : '') + '>' + esc(status) + '</span>';
    }

    function load() {
        return fetch(API + 'roomState', {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        }).then(function (r) { return r.json(); }).then(function (res) {
            if (res && res.unauthorized) { window.location.href = LOGIN_URL; return new Promise(function () { }); }
            if (!res || !res.success) throw new Error((res && res.message) || 'Could not load data.');
            state.buildings = res.buildings || [];
            state.rooms = res.rooms || [];
        });
    }

    function fillFilter() {
        var sel = $('rm-building');
        var keep = sel.value || 'all';
        sel.innerHTML = '<option value="all">All buildings</option>' + state.buildings.map(function (b) {
            return '<option value="' + esc(b.id) + '">' + esc(b.name) + '</option>';
        }).join('');
        sel.value = bldgById(keep) ? keep : 'all';
    }

    function render() {
        var bf = $('rm-building').value;
        var q = norm($('rm-search').value);

        function shownStatus(r) { return r.available ? 'Active' : 'Unavailable'; }

        var rooms = state.rooms.filter(function (r) {
            var b = bldgById(r.buildingId) || { name: '', code: '' };
            if (bf !== 'all' && r.buildingId !== bf) return false;
            return !q || norm(r.name + ' ' + b.name + ' ' + b.code + ' ' + shownStatus(r)).indexOf(q) > -1;
        });
        $('rooms-tbody').innerHTML = rooms.map(function (r) {
            var b = bldgById(r.buildingId) || { name: '—' };
            var note = (r.status === 'Active' && !r.available) ? 'Its building is unavailable' : '';
            return '<tr><td class="rmx-b">' + esc(shortBldg(b.name)) + '</td>' +
                '<td>' + esc(r.name) + '</td>' +
                '<td class="rmx-c">' + statusPill(shownStatus(r), note) + '</td></tr>';
        }).join('') || '<tr><td colspan="3" class="rmx-empty">No rooms found</td></tr>';
        $('rooms-count').textContent = state.rooms.length + ' rooms across ' + plural(state.buildings.length, 'building');
        $('rooms-foot').textContent = 'Showing ' + rooms.length + ' of ' + state.rooms.length + ' rooms';

        var blds = state.buildings.filter(function (b) {
            if (bf !== 'all' && b.id !== bf) return false;
            return !q || norm(b.name + ' ' + b.code + ' ' + b.status).indexOf(q) > -1;
        });
        $('buildings-tbody').innerHTML = blds.map(function (b) {
            return '<tr><td class="rmx-b">' + esc(shortBldg(b.name)) + '</td>' +
                '<td>' + esc(b.code) + '</td>' +
                '<td class="rmx-c">' + statusPill(b.status) + '</td></tr>';
        }).join('') || '<tr><td colspan="3" class="rmx-empty">No buildings found</td></tr>';
        $('buildings-count').textContent = plural(state.buildings.length, 'building') + ' registered';
        $('buildings-foot').textContent = 'Showing ' + blds.length + ' of ' + state.buildings.length + ' buildings';
    }

    /* same look as the Campus Director's dropdown */
    function initSelect(boxId) {
        var box = $(boxId);
        if (!box) return;
        var select = box.querySelector('select');
        var menu = box.querySelector('.cdc-dropdown');
        var label = box.querySelector('.cdc-selected-text');

        function build() {
            menu.innerHTML = '';
            Array.prototype.forEach.call(select.options, function (o) {
                var div = document.createElement('div');
                div.className = 'cdc-option' + (o.value === select.value ? ' active' : '');
                div.setAttribute('data-value', o.value);
                div.textContent = o.text;
                menu.appendChild(div);
            });
            var opt = select.options[select.selectedIndex];
            label.textContent = opt ? opt.text : '';
        }

        box.querySelector('.cdc-selected').addEventListener('click', function (e) {
            e.stopPropagation();
            var wasOpen = box.classList.contains('open');
            closeSelects();
            if (!wasOpen) { build(); box.classList.add('open'); }
        });
        menu.addEventListener('click', function (e) {
            var opt = e.target.closest('.cdc-option');
            if (!opt) return;
            select.value = opt.getAttribute('data-value');
            select.dispatchEvent(new Event('change', { bubbles: true }));
            build();
            box.classList.remove('open');
        });
        new MutationObserver(build).observe(select, { childList: true });
        select.addEventListener('change', build);
        build();
    }

    function closeSelects() {
        var open = document.querySelectorAll('.cdc-select.open');
        for (var i = 0; i < open.length; i++) open[i].classList.remove('open');
    }
    document.addEventListener('click', closeSelects);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSelects(); });

    function showError(err) {
        var msg = err && err.message ? err.message : 'Could not load data.';
        var html = '<tr><td colspan="3" style="text-align:center; color:#B3261E;">' + esc(msg) + '</td></tr>';
        $('rooms-tbody').innerHTML = html;
        $('buildings-tbody').innerHTML = html;
    }

    function init() {
        if (!$('rooms-tbody')) return;
        $('rm-search').addEventListener('input', render);
        $('rm-building').addEventListener('change', render);
        initSelect('rm-building-box');
        $('rooms-tbody').innerHTML = '<tr><td colspan="3" class="rmx-empty">Loading...</td></tr>';
        $('buildings-tbody').innerHTML = '<tr><td colspan="3" class="rmx-empty">Loading...</td></tr>';
        load().then(function () { fillFilter(); render(); }).catch(showError);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
