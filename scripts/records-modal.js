(function () {
    'use strict';
    var overlay = document.getElementById('recordOverlay');
    var dataEl = document.getElementById('recordData');
    if (!overlay || !dataEl) return;

    var rows = [];
    try { rows = JSON.parse(dataEl.textContent || '[]'); } catch (e) { rows = []; }

    function $(id) { return document.getElementById(id); }
    function setText(id, value, fallback) {
        var el = $(id);
        if (el) el.textContent = value || fallback || '';
    }

    function openRecord(index) {
        var d = rows[index];
        if (!d) return;
        setText('recTitle', d.title);
        setText('recGroup', d.id, 'Not recorded');
        setText('recAuthors', d.authors, 'Not recorded');
        setText('recProgram', d.program, 'Not recorded');
        setText('recAdviser', d.adviser, 'Not recorded');
        setText('recBatch', d.batch, 'Not recorded');
        setText('recStatus', d.status, 'Not recorded');
        setText('recSubmitted', d.submitted, 'Not recorded');
        setText('recUpdated', d.updated, 'Not recorded');
        setText('recAbstract', d.abstract, 'No abstract was recorded for this submission.');

        var badge = $('recClearance');
        if (badge) {
            badge.textContent = d.clearance;
            var pending = d.clearance !== 'Cleared';
            badge.style.borderColor = pending ? '#e5d7ad' : '';
            badge.style.background = pending ? '#fff8e7' : '';
            badge.style.setProperty('color', pending ? '#87651f' : '#176047', 'important');
        }

        // keywords can come as "[A, B]" or "A, B"
        var words = String(d.keywords || '').replace(/^\s*\[|\]\s*$/g, '').split(',')
            .map(function (w) { return w.trim(); }).filter(Boolean);
        var tags = $('recTags'), none = $('recNoTags');
        if (tags) {
            tags.textContent = '';
            words.forEach(function (k) {
                var s = document.createElement('span');
                s.textContent = k;
                tags.appendChild(s);
            });
            tags.hidden = words.length === 0;
        }
        if (none) none.hidden = words.length > 0;

        overlay.hidden = false;
        document.body.style.overflow = 'hidden';
        var scroller = overlay.querySelector('.repo-modal');
        if (scroller) scroller.scrollTop = 0;
    }

    function closeRecord() {
        overlay.hidden = true;
        document.body.style.overflow = '';
    }

    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!(t instanceof Element)) return;
        var row = t.closest('[data-record-open]');
        if (row) { openRecord(parseInt(row.getAttribute('data-i') || '-1', 10)); return; }
        if (t === overlay || t.closest('#recordClose')) closeRecord();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !overlay.hidden) { closeRecord(); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var t = e.target;
        if (!(t instanceof Element)) return;
        var row = t.closest('[data-record-open]');
        if (!row) return;
        e.preventDefault();
        openRecord(parseInt(row.getAttribute('data-i') || '-1', 10));
    });
})();
