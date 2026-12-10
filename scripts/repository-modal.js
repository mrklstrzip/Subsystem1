(function () {
    'use strict';
    var overlay = document.getElementById('repoOverlay');
    var dataEl = document.getElementById('repoData');
    if (!overlay || !dataEl) return;

    var rows = [];
    try { rows = JSON.parse(dataEl.textContent || '[]'); } catch (e) { rows = []; }

    function $(id) { return document.getElementById(id); }
    function setText(id, value, fallback) {
        var el = $(id);
        if (el) el.textContent = value || fallback || '';
    }

    function openRepo(index) {
        var d = rows[index];
        if (!d) return;
        setText('repoTitle', d.title);
        setText('repoAuthors', d.authors, 'Not recorded');
        setText('repoYear', d.year, 'Not recorded');
        setText('repoAdviser', d.adviser, 'Not recorded');
        setText('repoGroup', d.group, 'Not recorded');
        setText('repoFiled', d.filedOn, 'Not recorded');
        setText('repoStatus', d.status);
        var st = $('repoStatus');
        if (st) st.setAttribute('data-status', d.status || '');
        setText('repoSection', d.section, 'Not recorded');
        setText('repoAbstract', d.abstract, 'No abstract was recorded for this manuscript.');

        var tags = $('repoTags'), none = $('repoNoTags');
        if (tags) {
            tags.textContent = '';
            (d.keywords || []).forEach(function (k) {
                var s = document.createElement('span');
                s.textContent = k;
                tags.appendChild(s);
            });
            tags.hidden = !(d.keywords && d.keywords.length);
        }
        if (none) none.hidden = !!(d.keywords && d.keywords.length);

        overlay.hidden = false;
        document.body.style.overflow = 'hidden';
        var scroller = overlay.querySelector('.repo-modal');
        if (scroller) scroller.scrollTop = 0;
    }

    function closeRepo() {
        overlay.hidden = true;
        document.body.style.overflow = '';
    }

    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!(t instanceof Element)) return;
        var row = t.closest('[data-repo-open]');
        if (row) { openRepo(parseInt(row.getAttribute('data-i') || '-1', 10)); return; }
        if (t === overlay || t.closest('#repoClose')) closeRepo();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !overlay.hidden) { closeRepo(); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var t = e.target;
        if (!(t instanceof Element)) return;
        var row = t.closest('[data-repo-open]');
        if (!row) return;
        e.preventDefault();
        openRepo(parseInt(row.getAttribute('data-i') || '-1', 10));
    });
})();
